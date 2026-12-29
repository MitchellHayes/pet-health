import asyncio
import time

import pytest
from conftest import FEED_SECRET
from fastapi import WebSocket
from fastapi.testclient import TestClient
from sqlalchemy import delete
from starlette.websockets import WebSocketDisconnect

from pet_health import app as app_module
from pet_health.access.middleware import API_VERSION, OUTDATED, VERSION_HEADER
from pet_health.access.secrets import matches
from pet_health.app import create_app
from pet_health.config import Settings
from pet_health.models import CalendarFeed

ORIGIN = "https://pets.example.com"
HA_TOKEN = "h" * 32
NO_STORE = "private, no-store"
FEED = f"/calendar/{FEED_SECRET}.ics"


@pytest.fixture
def jwt_headers(make_token) -> dict:
    return {"Cf-Access-Jwt-Assertion": make_token()}


@pytest.fixture
def credentials(jwt_headers) -> dict:
    return {
        "none": {},
        "jwt": jwt_headers,
        "ha": {"Authorization": f"Bearer {HA_TOKEN}"},
        "ha as jwt": {"Cf-Access-Jwt-Assertion": HA_TOKEN},
    }


# Status codes in the order of the `credentials` above.
@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("GET", "/healthz", (200, 200, 200, 200)),
        ("GET", "/page", (401, 200, 401, 401)),
        ("GET", "/api/me", (401, 200, 401, 401)),
        ("GET", "/api/summary", (401, 200, 200, 401)),
        ("POST", "/api/summary", (401, 200, 401, 401)),
        ("POST", "/api/probe", (401, 200, 401, 401)),
        ("GET", FEED, (200, 200, 200, 200)),
        ("GET", "/calendar/wrong.ics", (404, 404, 404, 404)),
        ("POST", FEED, (404, 404, 404, 404)),
    ],
)
def test_who_can_reach_what(client, credentials, method, path, expected):
    origin = {"Origin": ORIGIN} if method == "POST" else {}
    statuses = tuple(
        client.request(method, path, headers={**headers, **origin}).status_code
        for headers in credentials.values()
    )
    assert statuses == expected


@pytest.mark.parametrize("path", [f"/calendar/{FEED_SECRET}", f"{FEED}/", "/calendar/"])
def test_only_the_exact_feed_url_is_served(client, jwt_headers, path):
    assert client.get(path, headers=jwt_headers, follow_redirects=False).status_code == 404


def test_head_is_not_allowed_on_the_feed(client):
    assert client.head(FEED).status_code == 404


@pytest.mark.parametrize("problem", ["forged", "expired", "wrong audience"])
def test_bad_jwts_get_401(client, make_token, other_rsa_key, problem):
    claims = {
        "forged": {"key": other_rsa_key},
        "expired": {"exp": int(time.time()) - 300},
        "wrong audience": {"aud": ["other"]},
    }[problem]
    response = client.get("/api/me", headers={"Cf-Access-Jwt-Assertion": make_token(**claims)})
    assert response.status_code == 401
    assert response.json() == {"detail": "Not signed in"}


def test_missing_jwt_looks_the_same_as_a_bad_one(client):
    response = client.get("/api/me")
    assert response.status_code == 401
    assert response.json() == {"detail": "Not signed in"}


def test_plain_email_header_is_ignored(client, make_token):
    plain = {"Cf-Access-Authenticated-User-Email": "a@example.com"}
    assert client.get("/api/me", headers=plain).status_code == 401

    token = make_token(email="b@example.com")
    response = client.get("/api/me", headers={**plain, "Cf-Access-Jwt-Assertion": token})
    assert response.json() == {"email": "b@example.com"}


@pytest.mark.parametrize("authorization", [b"Bearer ", "Bearer é".encode()])
def test_odd_bearer_tokens_are_refused_cleanly(client, authorization):
    response = client.get("/api/summary", headers={"Authorization": authorization})
    assert response.status_code == 401


@pytest.mark.parametrize("path", ["/calendar/.ics", "/calendar/é.ics"])
def test_odd_feed_secrets_are_refused_cleanly(client, path):
    assert client.get(path).status_code == 404


@pytest.mark.parametrize(
    ("candidate", "expected", "result"),
    [("é", "é", True), ("a", "b", False), ("", "", False), ("", "a", False), ("a", "", False)],
)
def test_matches(candidate, expected, result):
    assert matches(candidate, expected) is result


@pytest.mark.parametrize("path", ["/calendar/.ics", "/calendar/x.ics"])
def test_no_feed_secret_yet(app, client, path):
    with app.state.sessions.begin() as session:
        session.execute(delete(CalendarFeed))
    assert client.get(path).status_code == 404


def get_status_of_exact_path(app, path: str, headers: dict | list) -> int:
    """Calls the app directly, because HTTP clients tidy up unusual paths."""
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "https",
        "path": path,
        "raw_path": path.encode(),
        "root_path": "",
        "query_string": b"",
        "headers": [
            (name.lower().encode(), value.encode())
            for name, value in (headers.items() if isinstance(headers, dict) else headers)
        ],
        "client": ("127.0.0.1", 50000),
        "server": ("127.0.0.1", 8000),
    }
    sent = []

    async def receive() -> dict:
        return {"type": "http.request", "body": b""}

    async def send(message: dict) -> None:
        sent.append(message)

    asyncio.run(app(scope, receive, send))
    return sent[0]["status"]


@pytest.mark.parametrize(
    "path", ["/api/summary/", "//api/summary", "/api/summary/../pets", "/API/summary"]
)
def test_path_variants_stay_closed(app, credentials, path):
    # Shows the helper can get in, so a refusal below is about the path.
    assert get_status_of_exact_path(app, "/api/summary", credentials["ha"]) == 200
    assert get_status_of_exact_path(app, path, credentials["ha"]) == 401


@pytest.mark.parametrize(
    "origin",
    [None, "null", "https://evil.example", "https://pets.example.com.evil.example"],
)
def test_writes_from_another_site_are_refused(client, jwt_headers, origin):
    headers = jwt_headers if origin is None else {**jwt_headers, "Origin": origin}
    response = client.post("/api/probe", headers=headers)
    assert response.status_code == 403
    assert response.json() == {"detail": "Request came from another site"}


@pytest.mark.parametrize("method", ["PUT", "PATCH", "DELETE"])
def test_every_writing_method_needs_the_origin(client, jwt_headers, method):
    assert client.request(method, "/api/probe", headers=jwt_headers).status_code == 403


def test_writes_from_the_app_are_allowed(client, jwt_headers):
    response = client.post("/api/probe", headers={**jwt_headers, "Origin": ORIGIN})
    assert response.status_code == 200


def test_key_outage_is_503(client, fake_keys, jwt_headers):
    fake_keys.fail = True
    response = client.get("/api/me", headers=jwt_headers)
    assert response.status_code == 503
    assert response.json() == {"detail": "Can't check sign-in right now"}


@pytest.mark.parametrize(
    ("method", "path", "credential", "status"),
    [
        ("GET", "/api/summary", "jwt", 200),
        ("GET", "/api/summary", "ha", 200),
        ("GET", "/api/summary", "none", 401),
        ("POST", "/api/probe", "jwt", 403),
        ("GET", "/api/nothing", "jwt", 404),
        ("GET", FEED, "none", 200),
        ("GET", "/calendar/wrong.ics", "none", 404),
    ],
)
def test_no_store_everywhere(client, credentials, method, path, credential, status):
    response = client.request(method, path, headers=credentials[credential])
    assert response.status_code == status
    assert response.headers.get_list("cache-control") == [NO_STORE]


def test_no_store_on_503(client, fake_keys, jwt_headers):
    fake_keys.fail = True
    response = client.get("/api/me", headers=jwt_headers)
    assert response.status_code == 503
    assert response.headers.get_list("cache-control") == [NO_STORE]


@pytest.mark.parametrize("path", ["/api/broken", "/calendar/broken"])
def test_no_store_on_a_crash(app, jwt_headers, path):
    @app.get("/api/broken")
    def broken() -> None:
        raise RuntimeError("broken")

    if path.startswith("/calendar/"):
        # Losing the table makes the middleware's own lookup fail.
        CalendarFeed.__table__.drop(app.state.engine)
        path = FEED
    client = TestClient(app, raise_server_exceptions=False)
    response = client.get(path, headers={**jwt_headers, VERSION_HEADER: API_VERSION})
    assert response.status_code == 500
    assert response.headers.get_list("cache-control") == [NO_STORE]


def test_a_crash_still_reaches_the_server_log(app, client, jwt_headers):
    @app.get("/api/broken")
    def broken() -> None:
        raise RuntimeError("broken")

    with pytest.raises(RuntimeError, match="broken"):
        client.get("/api/broken", headers=jwt_headers)


@pytest.fixture
def dev_app(settings_values):
    values = {**settings_values, "auth_mode": "dev", "ha_token": ""}
    return create_app(Settings(_env_file=None, **values))


@pytest.mark.parametrize("base_url", ["http://127.0.0.1", "http://[::1]"])
def test_dev_mode(dev_app, base_url):
    response = TestClient(dev_app, base_url=base_url).get("/api/me")
    assert response.status_code == 200
    assert response.json() == {"email": "dev@localhost"}


@pytest.mark.parametrize("base_url", ["http://192.168.1.20", "http://testserver"])
def test_dev_mode_refuses_other_addresses(dev_app, base_url):
    assert TestClient(dev_app, base_url=base_url).get("/api/me").status_code == 403


def test_dev_mode_still_checks_origin(dev_app):
    client = TestClient(dev_app, base_url="http://127.0.0.1")
    assert client.post("/api/probe").status_code == 403


def test_an_unset_ha_token_matches_nothing(dev_app):
    # From another address, so that only the HA token could let this in.
    client = TestClient(dev_app, base_url="http://192.168.1.20")
    response = client.get("/api/summary", headers={"Authorization": "Bearer "})
    assert response.status_code == 403


def test_schema_is_protected(client, jwt_headers):
    assert client.get("/api/openapi.json").status_code == 401
    assert client.get("/api/openapi.json", headers=jwt_headers).status_code == 200


def test_websockets_are_closed(app, client, jwt_headers):
    @app.websocket("/api/socket")
    async def socket(websocket: WebSocket) -> None:
        await websocket.accept()

    with pytest.raises(WebSocketDisconnect) as closed:
        with client.websocket_connect("/api/socket", headers=jwt_headers):
            pass
    assert closed.value.code == 1008


def test_unknown_connection_types_are_closed(app):
    sent = []

    async def send(message: dict) -> None:
        sent.append(message)

    asyncio.run(app({"type": "mystery"}, None, send))
    assert sent == [{"type": "websocket.close", "code": 1008}]


def test_lifespan_passes_through(app):
    with TestClient(app) as client:
        assert client.get("/healthz").status_code == 200


def test_keys_come_from_the_team_domain(settings, jwt_headers, fake_keys, monkeypatch):
    issuers = []

    async def fetch_keys(issuer: str) -> dict:
        issuers.append(issuer)
        return await fake_keys()

    monkeypatch.setattr(app_module, "fetch_keys", fetch_keys)
    client = TestClient(create_app(settings))
    assert client.get("/api/me", headers=jwt_headers).status_code == 200
    assert client.get("/api/me", headers=jwt_headers).status_code == 200
    # Once, because the app keeps one key cache.
    assert issuers == ["https://team.cloudflareaccess.com"]


@pytest.mark.parametrize(
    ("host", "status"),
    [
        ("localhost:5173", 200),
        ("LocalHost", 200),
        ("127.0.0.1:8000", 200),
        ("[::1]:8000", 200),
        ("[::1]", 200),
        ("evil.example:8000", 403),
        ("evil.example", 403),
        ("localhost.evil.example", 403),
        ("[::1].evil.example", 403),
        ("localhost:8000@evil.example", 403),
        ("::1", 403),
        ("", 403),
    ],
)
def test_dev_mode_checks_the_host_header(dev_app, host, status):
    # The connection is from this computer, so only the Host header differs.
    assert get_status_of_exact_path(dev_app, "/api/me", [("Host", host)]) == status


@pytest.mark.parametrize(
    "headers",
    [
        [],
        [("Host", "localhost"), ("Host", "localhost")],
        [("Host", "localhost"), ("Host", "evil.example")],
    ],
    ids=["missing", "twice", "two names"],
)
def test_dev_mode_needs_exactly_one_host_header(dev_app, headers):
    assert get_status_of_exact_path(dev_app, "/api/me", headers) == 403


@pytest.mark.parametrize("version", [None, "1", "3", ""])
def test_an_app_of_another_version_is_told_to_update(app, api, pet, version):
    """A phone keeps the old app until it is closed, and that would misread the answers."""
    headers = {name: value for name, value in api.headers.items() if name != VERSION_HEADER}
    if version is not None:
        headers[VERSION_HEADER] = version
    old = TestClient(app, headers=headers)
    weight = {"pet_id": pet["id"], "weighed_on": "2027-03-01", "weight_lb": 40}
    for response in (
        old.get("/api/today"),
        # What the app before pets asks for, and what it would save.
        old.get("/api/dogs"),
        old.get("/api/care-items", params={"dog_id": 1}),
        old.post("/api/weights", json=weight),
        old.delete(f"/api/pets/{pet['id']}"),
    ):
        assert response.status_code == 410
        assert response.json() == {"detail": OUTDATED}
        assert response.headers["cache-control"] == NO_STORE
    assert api.get("/api/weights").json() == []
    # These work with any version, or with none.
    for path in ("/healthz", "/api/me", "/api/summary", "/api/sign-in"):
        assert old.get(path, follow_redirects=False).status_code in (200, 303)


def test_signing_in_comes_before_the_version(app):
    assert TestClient(app).get("/api/today").status_code == 401
