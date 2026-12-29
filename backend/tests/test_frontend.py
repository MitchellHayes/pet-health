import pytest
from fastapi.testclient import TestClient

from pet_health.access.middleware import API_VERSION, VERSION_HEADER
from pet_health.app import create_app

PAGE = "<!doctype html><title>Pet health</title>"
SCRIPT = "console.log('app')"
SECRET = "outside the frontend folder"


@pytest.fixture
def settings_values(settings_values, tmp_path) -> dict:
    """Points the app at a small stand-in for the frontend build."""
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text(PAGE)
    (dist / "assets" / "app.js").write_text(SCRIPT)
    (tmp_path / "secret.txt").write_text(SECRET)
    return {**settings_values, "frontend_dir": dist}


@pytest.fixture
def signed_in(client, make_token) -> TestClient:
    client.headers["cf-access-jwt-assertion"] = make_token()
    return client


@pytest.mark.parametrize("path", ["/", "/index.html", "/pets/1", "/assets-guide"])
def test_page_paths_get_the_page_and_are_revalidated(signed_in, path):
    response = signed_in.get(path)

    assert response.status_code == 200
    assert response.text == PAGE
    assert response.headers["Cache-Control"] == "no-cache"


def test_head_of_a_page_path(signed_in):
    response = signed_in.head("/pets/1")

    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-cache"


def test_unchanged_page_is_still_revalidated(signed_in):
    etag = signed_in.get("/pets/1").headers["ETag"]

    response = signed_in.get("/pets/1", headers={"If-None-Match": etag})

    assert response.status_code == 304
    assert response.headers["Cache-Control"] == "no-cache"


def test_other_methods_never_get_the_page(signed_in, settings):
    response = signed_in.post("/pets/1", headers={"Origin": settings.app_origin})

    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}


def test_built_file_is_served(signed_in):
    response = signed_in.get("/assets/app.js")

    assert response.status_code == 200
    assert response.text == SCRIPT


@pytest.mark.parametrize(
    "name, kind",
    [("sw.js", "text/javascript"), ("manifest.webmanifest", "application/manifest+json")],
)
def test_worker_and_manifest(signed_in, settings, name, kind):
    """Browsers always check them, and a missing one is never the page."""
    missing = signed_in.get(f"/{name}")
    assert missing.status_code == 404
    assert PAGE not in missing.text

    (settings.frontend_dir / name).write_text("{}")
    response = signed_in.get(f"/{name}")
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-cache"
    assert response.headers["Content-Type"].split(";")[0] == kind


def test_missing_asset_is_not_the_page(signed_in):
    response = signed_in.get("/assets/missing.js")

    assert response.status_code == 404
    assert PAGE not in response.text


@pytest.mark.parametrize(
    "path", ["/api", "/api/nope", "http://testserver//api/nope", "/healthz/nope", "/calendar"]
)
def test_server_paths_never_get_the_page(signed_in, path):
    response = signed_in.get(path, headers={"Accept": "text/html"})

    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}


def test_unknown_api_path_is_404_for_writes_too(signed_in, settings):
    response = signed_in.post("/api/nope", headers={"Origin": settings.app_origin})

    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}


def test_routes_still_answer_as_before(signed_in, settings):
    assert signed_in.get("/api/me").json() == {"email": "a@example.com"}
    # A known path with the wrong method stays a 405.
    post = signed_in.post("/api/me", headers={"Origin": settings.app_origin})
    assert post.status_code == 405


@pytest.mark.parametrize("path", ["/%2e%2e/secret.txt", "/assets/%2e%2e/%2e%2e/secret.txt"])
def test_files_outside_the_folder_stay_private(signed_in, path):
    response = signed_in.get(path)

    assert SECRET not in response.text


@pytest.mark.parametrize("path", ["/", "/assets/app.js"])
def test_frontend_needs_sign_in(client, path):
    assert client.get(path).status_code == 401


def test_app_starts_without_a_build(settings, fake_keys, make_token, tmp_path):
    settings.frontend_dir = tmp_path / "not-built"
    app = create_app(settings, fetch=fake_keys)
    client = TestClient(app, headers={"cf-access-jwt-assertion": make_token(), VERSION_HEADER: API_VERSION})

    assert client.get("/healthz").text == "ok"
    response = client.get("/api/nope")
    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}
    app.state.engine.dispose()


@pytest.mark.parametrize("built", [True, False], ids=["build", "no build"])
def test_no_slash_redirects(settings, fake_keys, make_token, tmp_path, built):
    if not built:
        settings.frontend_dir = tmp_path / "not-built"
    app = create_app(settings, fetch=fake_keys)
    client = TestClient(app, headers={"cf-access-jwt-assertion": make_token(), VERSION_HEADER: API_VERSION})

    response = client.get("/api/me/", follow_redirects=False)

    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}
    app.state.engine.dispose()
