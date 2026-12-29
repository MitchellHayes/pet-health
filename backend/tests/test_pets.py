import json
from datetime import date, datetime, timedelta

import pytest

REX = {"name": "Rex", "sex": "male", "breed": "Mixed"}
# Everything a PUT must send.
WHOLE_REX = REX | {
    "species": "cat",
    "color": "blue",
    "birth_date": "2020-05-01",
    "birth_date_is_estimate": True,
}
GONE = {"detail": "That pet no longer exists"}


def test_crud(api):
    new = WHOLE_REX
    created = api.post("/api/pets", json=new)
    assert created.status_code == 201
    pet = created.json()
    assert pet == new | {"id": pet["id"], "photo_document_id": None, "archived": False}
    url = f"/api/pets/{pet['id']}"

    assert api.get("/api/pets").json() == [pet]
    assert api.get(url).json() == pet

    changed = api.put(url, json=new | {"name": "Max"})
    assert changed.status_code == 200
    assert changed.json() == pet | {"name": "Max"}
    assert api.get(url).json() == pet | {"name": "Max"}

    assert api.put(f"{url}/archived", json={"archived": True}).status_code == 200
    deleted = api.delete(url)
    assert deleted.status_code == 204
    assert deleted.content == b""
    for response in (api.get(url), api.put(url, json=new), api.delete(url)):
        assert response.status_code == 404
        assert response.json() == GONE


def test_list_is_in_the_order_added(api):
    for name in ("Zed", "Abe", "Mo"):
        api.post("/api/pets", json=REX | {"name": name})
    assert [pet["name"] for pet in api.get("/api/pets").json()] == ["Zed", "Abe", "Mo"]


def test_text_is_tidied(api):
    response = api.post("/api/pets", json=REX | {"name": "  Rex  "})
    assert response.json()["name"] == "Rex"


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("name", ""),
        ("name", "   "),
        ("name", "x" * 101),
        ("sex", "other"),
        ("species", "bird"),
        ("species", None),
        ("color", "red"),
        ("breed", "x" * 101),
        ("birth_date", 0),
        ("birth_date", "2027-03-11"),  # tomorrow
        ("birth_date", "1989-12-31"),
        ("birth_date", "2027-02-29"),
        ("birth_date", "2027-01-01T00:00:00"),
        ("photo_document_id", 1),
        ("id", 5),
    ],
)
def test_bad_fields(api, pet, field, value):
    url = f"/api/pets/{pet['id']}"
    for response in (
        api.post("/api/pets", json=REX | {field: value}),
        api.put(url, json=WHOLE_REX | {field: value}),
    ):
        assert response.status_code == 422
        assert response.json()["detail"][0]["loc"][-1] == field
    assert api.get("/api/pets").json() == [pet]


@pytest.mark.parametrize("field", WHOLE_REX)
def test_a_change_needs_every_field(api, field):
    pet = api.post("/api/pets", json=WHOLE_REX).json()
    url = f"/api/pets/{pet['id']}"
    body = WHOLE_REX | {"name": "Max"}
    del body[field]
    response = api.put(url, json=body)
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert (error["type"], error["loc"][-1]) == ("missing", field)
    assert api.get(url).json() == pet


def test_a_change_can_clear_the_birth_date(api):
    pet = api.post("/api/pets", json=WHOLE_REX).json()
    changed = api.put(f"/api/pets/{pet['id']}", json=WHOLE_REX | {"birth_date": None})
    assert changed.status_code == 200
    assert changed.json() == pet | {"birth_date": None}


def post_raw(api, body: str):
    """Sends JSON as written, because the client can't encode a lone surrogate itself."""
    return api.post("/api/pets", content=body, headers={"Content-Type": "application/json"})


@pytest.mark.parametrize("field", ["name", "breed"])
def test_text_that_cannot_be_saved_is_refused(api, field):
    body = json.dumps(REX | {field: "\ud800"})  # written as the escape \ud800
    response = post_raw(api, body)
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == field
    assert api.get("/api/pets").json() == []


def test_an_unknown_field_that_cannot_be_encoded_is_refused(api):
    response = post_raw(api, json.dumps(REX | {"\ud800": 1}))
    assert response.status_code == 422
    # Pydantic can't name such a field, so the error is about the body as a whole.
    assert response.json()["detail"][0]["loc"] == ["body"]


def test_errors_do_not_repeat_what_was_sent(api):
    response = api.post("/api/pets", json=REX | {"sex": "other"})
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error.keys() == {"type", "loc", "msg"}


@pytest.mark.parametrize("number", [2**63, 0, -1])
def test_huge_ids(api, number):
    url = f"/api/pets/{number}"
    for response in (api.get(url), api.put(url, json=WHOLE_REX), api.delete(url)):
        assert response.status_code in (404, 422)


def test_schema_lists_the_endpoints(api):
    assert "/api/pets" in api.get("/api/openapi.json").json()["paths"]


@pytest.mark.parametrize(
    ("utc", "latest_allowed"),
    [
        ("2027-03-11T04:59:59+00:00", "2027-03-10"),  # 23:59:59 in New York
        ("2027-03-11T05:00:00+00:00", "2027-03-11"),  # midnight in New York
        ("2027-07-01T03:59:59+00:00", "2027-06-30"),  # summer time
        ("2027-07-01T04:00:00+00:00", "2027-07-01"),
    ],
)
def test_today_is_local(api, now, utc, latest_allowed):
    now.value = datetime.fromisoformat(utc)
    day = date.fromisoformat(latest_allowed)
    good = api.post("/api/pets", json=REX | {"birth_date": str(day)})
    bad = api.post("/api/pets", json=REX | {"birth_date": str(day + timedelta(days=1))})
    assert (good.status_code, bad.status_code) == (201, 422)


def test_a_name_that_is_there_is_refused(api, pet):
    response = api.post("/api/pets", json=REX | {"name": " rEX "})
    assert response.status_code == 409
    assert response.json() == {"detail": "rEX has already been added"}
    assert api.get("/api/pets").json() == [pet]


def test_the_least_there_is(api):
    created = api.post("/api/pets", json={"name": "Bo", "sex": "female"}).json()
    assert (created["species"], created["color"], created["breed"]) == ("dog", "gray", "")


def test_changing_the_species_leaves_its_records(api, pet, shot):
    assert api.put(f"/api/pets/{pet['id']}", json=WHOLE_REX).json()["species"] == "cat"
    assert api.get("/api/care-items", params={"pet_id": pet["id"]}).json() == [shot]


def test_a_dog_and_a_cat_cannot_have_one_name(api, pet):
    response = api.post("/api/pets", json=REX | {"species": "cat"})
    assert response.status_code == 409
