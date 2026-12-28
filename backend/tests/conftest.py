import pytest

from pet_health.config import Settings
from pet_health.db import make_engine, migrate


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
