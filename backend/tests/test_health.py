import pytest

from pet_health.app import create_app


def test_healthz(client):
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.text == "ok"


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_docs_pages_are_off(client, make_token, path):
    # Signed in, so that a 404 means there is no such page.
    headers = {"Cf-Access-Jwt-Assertion": make_token()}
    assert client.get(path, headers=headers).status_code == 404


def test_create_app_touches_no_files(settings, tmp_path):
    create_app(settings)
    assert list(tmp_path.iterdir()) == []
