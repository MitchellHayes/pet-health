import asyncio
import functools
import time

import httpx2
import pytest

from pet_health.access.jwt import AccessDenied, JwtVerifier
from pet_health.access.keys import KeyCache, KeysUnavailable, fetch_keys


class Clock:
    """The key cache's clock. Token times are checked against the real one."""

    def __init__(self) -> None:
        self.time = 1000.0

    def __call__(self) -> float:
        return self.time


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def cache(fake_keys, clock) -> KeyCache:
    return KeyCache(fake_keys, now=clock)


@pytest.fixture
def verifier(cache, settings) -> JwtVerifier:
    return JwtVerifier(cache, settings.issuer, settings.cf_access_aud)


@pytest.fixture
def verify(verifier):
    return lambda token: asyncio.run(verifier.verify(token))


def test_valid_token_returns_email(verify, make_token):
    assert verify(make_token()) == "a@example.com"


REFUSED = {
    "forged": lambda make, other: make(key=other),
    "expired": lambda make, other: make(exp=int(time.time()) - 300),
    "wrong audience": lambda make, other: make(aud=["other"]),
    "wrong issuer": lambda make, other: make(iss="https://evil.cloudflareaccess.com"),
    "alg none": lambda make, other: make(alg="none"),
    "alg HS256": lambda make, other: make(alg="HS256"),
    "alg RS512": lambda make, other: make(alg="RS512"),
    **{
        f"no {claim}": lambda make, other, claim=claim: make(drop=[claim])
        for claim in ("exp", "iat", "iss", "aud", "email")
    },
    "empty email": lambda make, other: make(email=""),
    "email not text": lambda make, other: make(email=["a@example.com"]),
    "not yet valid": lambda make, other: make(nbf=int(time.time()) + 300),
    "empty": lambda make, other: "",
    "one part": lambda make, other: "abc",
    "three letters": lambda make, other: "a.b.c",
    "accents": lambda make, other: "é.é.é",
    "lone surrogate": lambda make, other: "\ud800.a.b",
    "unknown key": lambda make, other: make(kid="nope"),
    "empty key ID": lambda make, other: make(kid=""),
}


@pytest.mark.parametrize("case", REFUSED)
def test_refused(case, verify, make_token, other_rsa_key):
    with pytest.raises(AccessDenied):
        verify(REFUSED[case](make_token, other_rsa_key))


def test_small_clock_drift_is_accepted(verify, make_token):
    ahead = int(time.time()) + 10
    assert verify(make_token(iat=ahead, nbf=ahead)) == "a@example.com"


def test_keys_are_cached(verify, make_token, fake_keys):
    verify(make_token())
    verify(make_token())
    assert fake_keys.calls == 1


def test_concurrent_callers_share_one_fetch(verifier, make_token, fake_keys):
    async def verify_many():
        return await asyncio.gather(*(verifier.verify(make_token()) for _ in range(5)))

    assert asyncio.run(verify_many()) == ["a@example.com"] * 5
    assert fake_keys.calls == 1


def test_old_keys_are_refreshed(verify, make_token, fake_keys, clock, other_rsa_key):
    verify(make_token())
    fake_keys.publish("k2", other_rsa_key)
    clock.time += 3601
    with pytest.raises(AccessDenied):  # k1 has been withdrawn
        verify(make_token())
    assert fake_keys.calls == 2


def test_key_rotation(verify, make_token, fake_keys, clock, other_rsa_key):
    verify(make_token())
    fake_keys.publish("k2", other_rsa_key)
    clock.time += 11
    assert verify(make_token(key=other_rsa_key, kid="k2")) == "a@example.com"
    assert fake_keys.calls == 2


def test_unknown_key_flood(verify, make_token, fake_keys, clock):
    for number in range(50):
        clock.time += 0.1
        with pytest.raises(AccessDenied):
            verify(make_token(kid=f"junk-{number}"))
    assert fake_keys.calls <= 2


def test_outage_with_cached_keys(verify, make_token, fake_keys, clock):
    verify(make_token())
    fake_keys.fail = True
    clock.time += 3601
    assert verify(make_token()) == "a@example.com"
    assert fake_keys.calls == 2
    with pytest.raises(AccessDenied):
        verify(make_token(kid="nope"))


@pytest.mark.parametrize(
    "body",
    [
        None,
        [],
        {},
        {"keys": None},
        {"keys": "k1"},
        {"keys": []},
        {"keys": ["junk", {}, {"kty": "RSA", "kid": "k1"}]},
    ],
)
def test_useless_answer_keeps_cached_keys(body, verify, make_token, fake_keys, clock):
    verify(make_token())
    fake_keys.body = body
    clock.time += 3601
    assert verify(make_token()) == "a@example.com"
    assert fake_keys.calls == 2


def test_failed_refresh_is_limited_too(verify, make_token, fake_keys, clock):
    verify(make_token())
    fake_keys.fail = True
    clock.time += 3601
    verify(make_token())
    clock.time += 9
    verify(make_token())
    assert fake_keys.calls == 2
    clock.time += 1
    verify(make_token())
    assert fake_keys.calls == 3


def test_outage_without_cached_keys(verify, make_token, fake_keys, clock):
    fake_keys.fail = True
    with pytest.raises(KeysUnavailable):
        verify(make_token())
    with pytest.raises(KeysUnavailable):  # limited, so there is no second fetch
        verify(make_token())
    assert fake_keys.calls == 1

    fake_keys.fail = False
    clock.time += 10
    assert verify(make_token()) == "a@example.com"


def test_no_usable_keys_at_all(verify, make_token, fake_keys):
    fake_keys.body = {"keys": []}
    with pytest.raises(KeysUnavailable):
        verify(make_token())


def test_unusable_keys_are_skipped(verify, make_token, fake_keys):
    [good] = fake_keys.body["keys"]
    fake_keys.body = {"keys": ["junk", {"kty": "nope", "kid": "x"}, {**good, "kid": 5}, good]}
    assert verify(make_token()) == "a@example.com"


@pytest.fixture
def cloudflare(monkeypatch):
    """Answers `fetch_keys` without the network, and records what it asked for."""

    class Cloudflare:
        requests: list[httpx2.Request] = []
        response = httpx2.Response(200, json={"keys": []})

        def handle(self, request):
            self.requests.append(request)
            return self.response

    fake = Cloudflare()
    client = functools.partial(httpx2.AsyncClient, transport=httpx2.MockTransport(fake.handle))
    monkeypatch.setattr(httpx2, "AsyncClient", client)
    return fake


def fetch(issuer="https://team.cloudflareaccess.com"):
    return asyncio.run(fetch_keys(issuer))


def test_fetch_keys_asks_for_the_team_certs(cloudflare):
    assert fetch() == {"keys": []}
    [request] = cloudflare.requests
    assert request.method == "GET"
    assert str(request.url) == "https://team.cloudflareaccess.com/cdn-cgi/access/certs"
    assert set(request.extensions["timeout"].values()) == {5}


@pytest.mark.parametrize(
    "response",
    [
        httpx2.Response(500, json={"keys": []}),
        httpx2.Response(201, json={"keys": []}),
        httpx2.Response(404),
        httpx2.Response(302, headers={"location": "https://evil.example.com/certs"}),
    ],
    ids=["server error", "created", "not found", "redirect"],
)
def test_fetch_keys_needs_a_200(cloudflare, response):
    cloudflare.response = response
    with pytest.raises(ValueError, match=str(response.status_code)):
        fetch()
    assert len(cloudflare.requests) == 1  # a redirect is not followed


def test_invalid_json_keeps_cached_keys(cloudflare, fake_keys, clock, settings, make_token):
    cache = KeyCache(functools.partial(fetch_keys, settings.issuer), now=clock)
    verifier = JwtVerifier(cache, settings.issuer, settings.cf_access_aud)
    cloudflare.response = httpx2.Response(200, json=fake_keys.body)
    asyncio.run(verifier.verify(make_token()))

    cloudflare.response = httpx2.Response(200, content=b"<html>Sign in</html>")
    clock.time += 3601

    assert asyncio.run(verifier.verify(make_token())) == "a@example.com"
    assert len(cloudflare.requests) == 2


def test_each_unloadable_key_is_logged(verify, make_token, fake_keys, caplog):
    [good] = fake_keys.body["keys"]
    bad = {"kty": "nope", "kid": "broken-key", "n": "key-material"}
    fake_keys.body = {"keys": [bad, "junk", good]}

    assert verify(make_token()) == "a@example.com"

    assert [record.getMessage() for record in caplog.records] == [
        "Could not load Cloudflare Access key 'broken-key': InvalidKeyError",
        "Could not load Cloudflare Access key None: AttributeError",
    ]
    assert {record.levelname for record in caplog.records} == {"WARNING"}
