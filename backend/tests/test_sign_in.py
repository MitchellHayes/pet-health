import pytest


@pytest.mark.parametrize("query", ["", "?next=https://evil.example"])
def test_sign_in(api, query):
    response = api.get(f"/api/sign-in{query}", follow_redirects=False)
    assert response.status_code == 303
    assert response.headers["Location"] == "/"
    assert response.headers["Cache-Control"] == "private, no-store"


def test_sign_in_needs_a_jwt(client):
    response = client.get("/api/sign-in", follow_redirects=False)
    assert response.status_code == 401
    assert "Location" not in response.headers
