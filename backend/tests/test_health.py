import pytest
from fastapi.testclient import TestClient

from pet_health.app import create_app


@pytest.fixture
def client(settings):
    return TestClient(create_app(settings))


def test_healthz(client):
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.text == "ok"


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_docs_pages_are_off(client, path):
    assert client.get(path).status_code == 404


def test_schema_is_under_api(client):
    assert client.get("/api/openapi.json").status_code == 200


def test_create_app_touches_no_files(settings, tmp_path):
    create_app(settings)
    assert list(tmp_path.iterdir()) == []
