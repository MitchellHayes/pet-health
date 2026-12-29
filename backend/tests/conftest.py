import asyncio
import json
import time
from datetime import datetime, timezone

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import FastAPI, Response
from fastapi.testclient import TestClient

from pet_health.app import create_app
from pet_health.config import Settings
from pet_health.db import make_engine, migrate, prepare_data_dir
from pet_health.models import CalendarFeed

FEED_SECRET = "s" * 43


@pytest.fixture(autouse=True)
def clean_environment(monkeypatch):
    """Settings in the developer's shell, such as TZ or HOST, must not reach the tests."""
    for name in Settings.model_fields:
        monkeypatch.delenv(name.upper(), raising=False)


@pytest.fixture
def settings_values(tmp_path) -> dict:
    return {
        "app_origin": "https://pets.example.com",
        "data_dir": tmp_path / "data",
        "cf_team_domain": "team.cloudflareaccess.com",
        "cf_access_aud": "test-aud",
        "ha_token": "h" * 32,
        # Never created, so tests don't pick up a real frontend build.
        "frontend_dir": tmp_path / "no-frontend",
    }


@pytest.fixture
def settings(settings_values) -> Settings:
    return Settings(_env_file=None, **settings_values)


@pytest.fixture
def engine(tmp_path):
    engine = make_engine(tmp_path)
    migrate(engine)
    yield engine
    engine.dispose()


@pytest.fixture(scope="session")
def rsa_key() -> rsa.RSAPrivateKey:
    """Signs the tokens. `fake_keys` publishes its public half as "k1"."""
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


@pytest.fixture(scope="session")
def other_rsa_key() -> rsa.RSAPrivateKey:
    """A key nobody has published, for forged tokens and key rotation."""
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


@pytest.fixture
def make_token(rsa_key, settings_values):
    """Makes a token that is valid for `settings`, unless the arguments say otherwise."""

    def make(*, key=None, kid="k1", alg="RS256", drop=(), **claims) -> str:
        now = int(time.time())
        payload = {
            "iss": f"https://{settings_values['cf_team_domain']}",
            "aud": [settings_values["cf_access_aud"]],
            "email": "a@example.com",
            "iat": now,
            "exp": now + 300,
            **claims,
        }
        for name in drop:
            del payload[name]
        if key is None and alg != "none":
            key = "s" * 32 if alg.startswith("HS") else rsa_key
        return jwt.encode(payload, key, algorithm=alg, headers={"kid": kid})

    return make


class FakeKeys:
    """Stands in for fetching Cloudflare's keys."""

    def __init__(self) -> None:
        self.calls = 0
        self.fail = False
        self.body: object = {"keys": []}

    def publish(self, kid: str, private_key: rsa.RSAPrivateKey) -> None:
        """Replaces the key set with this one key."""
        jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(private_key.public_key()))
        self.body = {"keys": [{**jwk, "kid": kid, "alg": "RS256", "use": "sig"}]}

    async def __call__(self) -> dict:
        self.calls += 1
        await asyncio.sleep(0)  # let concurrent callers run, as a real request would
        if self.fail:
            raise OSError("Cloudflare is unreachable")
        return self.body


@pytest.fixture
def fake_keys(rsa_key) -> FakeKeys:
    keys = FakeKeys()
    keys.publish("k1", rsa_key)
    return keys


class FakeClock:
    """Stands in for the clock, so tests choose what time it is. Set `value` to move it."""

    def __init__(self) -> None:
        self.value = datetime.fromisoformat("2027-03-10T17:00:00+00:00")

    def __call__(self) -> datetime:
        return self.value


@pytest.fixture
def now() -> FakeClock:
    return FakeClock()


@pytest.fixture
def app(settings, fake_keys, now):
    """The real app on a migrated database, with a feed secret and some probe routes."""
    prepare_data_dir(settings.data_dir)
    app = create_app(settings, fetch=fake_keys, now=now)
    migrate(app.state.engine)
    with app.state.sessions.begin() as session:
        session.add(CalendarFeed(id=1, secret=FEED_SECRET, created_at=datetime.now(timezone.utc)))
    _add_probe_routes(app)
    yield app
    app.state.engine.dispose()


def _add_probe_routes(app: FastAPI) -> None:
    """Stands in for endpoints that don't exist yet."""

    # The reads ask to be cached, which the app must overrule.
    @app.get("/api/summary")
    def read_summary(response: Response) -> None:
        response.headers["Cache-Control"] = "public, max-age=60"

    @app.post("/api/summary")
    def write_summary() -> None: ...

    @app.post("/api/probe")
    def probe() -> None: ...

    @app.get("/calendar/{name}")
    def feed(name: str, response: Response) -> None:
        response.headers["Cache-Control"] = "public, max-age=60"

    @app.get("/page")
    def page() -> None: ...


@pytest.fixture
def client(app) -> TestClient:
    return TestClient(app)


@pytest.fixture
def api(app, make_token, settings_values) -> TestClient:
    """A client that is signed in and sends the app's own Origin, as the frontend does."""
    headers = {
        "Cf-Access-Jwt-Assertion": make_token(),
        "Origin": settings_values["app_origin"],
    }
    return TestClient(app, headers=headers)


@pytest.fixture
def dog(api) -> dict:
    response = api.post("/api/dogs", json={"name": "Rex", "sex": "male", "breed": "Mixed"})
    assert response.status_code == 201
    return response.json()


@pytest.fixture
def shot(api, dog) -> dict:
    """A shot with no dates yet."""
    response = api.post(
        "/api/care-items", json={"dog_id": dog["id"], "kind": "shot", "name": "DHPP"}
    )
    assert response.status_code == 201
    return response.json()


@pytest.fixture
def med(api, dog) -> dict:
    """A med that repeats every month."""
    new = {"dog_id": dog["id"], "kind": "med", "name": "Heartworm"}
    response = api.post("/api/care-items", json=new | {"repeat_every": 1, "repeat_unit": "month"})
    assert response.status_code == 201
    return response.json()
