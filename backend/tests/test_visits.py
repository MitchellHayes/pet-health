import pytest

GONE = {"detail": "That visit no longer exists"}


def new_visit(pet: dict, visited_on: str = "2027-03-01", **fields) -> dict:
    return {"pet_id": pet["id"], "visited_on": visited_on} | fields


CHANGEABLE = ("visited_on", "clinic", "reason", "notes", "document_id")


def change_of(visit: dict, **fields) -> dict:
    """The body of a PUT that keeps the visit as it is, apart from `fields`."""
    return {name: visit[name] for name in CHANGEABLE} | fields


def add_visit(api, pet: dict, visited_on: str = "2027-03-01", **fields) -> dict:
    response = api.post("/api/visits", json=new_visit(pet, visited_on, **fields))
    assert response.status_code == 201
    return response.json()


def assert_invalid(response, field: str) -> None:
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == field


def test_crud(api, pet):
    new = new_visit(pet, clinic="North", reason="Limping", notes="Rest for a week")
    created = api.post("/api/visits", json=new)
    assert created.status_code == 201
    visit = created.json()
    assert visit == new | {"id": visit["id"], "document_id": None, "document": None}
    url = f"/api/visits/{visit['id']}"

    assert api.get("/api/visits").json() == [visit]
    assert api.get(url).json() == visit

    changed = api.put(url, json=change_of(visit, clinic="South", notes=None))
    assert changed.status_code == 200
    assert changed.json() == visit | {"clinic": "South", "notes": None}
    assert api.get(url).json() == changed.json()

    deleted = api.delete(url)
    assert deleted.status_code == 204
    assert deleted.content == b""
    for response in (api.get(url), api.put(url, json=change_of(visit)), api.delete(url)):
        assert response.status_code == 404
        assert response.json() == GONE


def test_newest_first(api, pet):
    middle = add_visit(api, pet, "2027-02-01")
    oldest = add_visit(api, pet, "2027-01-01")
    newest = add_visit(api, pet, "2027-03-01")
    same_day = add_visit(api, pet, "2027-02-01")
    assert api.get("/api/visits").json() == [newest, same_day, middle, oldest]


def test_filter_by_pet(api, pet):
    other = api.post("/api/pets", json={"name": "Bo", "sex": "female", "breed": "Mixed"}).json()
    mine = add_visit(api, pet, "2027-03-01")
    theirs = add_visit(api, other, "2027-02-01")

    def listed(**params):
        return api.get("/api/visits", params=params).json()

    assert listed() == [mine, theirs]
    assert listed(pet_id=pet["id"]) == [mine]
    assert listed(pet_id=other["id"]) == [theirs]
    assert_invalid(api.get("/api/visits", params={"pet_id": 2**63}), "pet_id")


BAD_FIELDS = [
    ("visited_on", "2027-03-11"),
    ("visited_on", "1989-12-31"),
    ("visited_on", None),
    ("clinic", "x" * 201),
    ("reason", "x" * 201),
    ("notes", "x" * 5001),
    ("document_id", 1),
]


@pytest.mark.parametrize(("field", "value"), [*BAD_FIELDS, ("pet_id", 999), ("pet_id", 2**63)])
def test_bad_fields(api, pet, field, value):
    body = new_visit(pet) | {field: value}
    assert_invalid(api.post("/api/visits", json=body), field)
    assert api.get("/api/visits").json() == []


def test_date_is_required(api, pet):
    assert_invalid(api.post("/api/visits", json={"pet_id": pet["id"]}), "visited_on")


@pytest.mark.parametrize(("field", "value"), [*BAD_FIELDS, ("pet_id", 1)])
def test_bad_fields_in_a_change(api, pet, field, value):
    visit = add_visit(api, pet)
    url = f"/api/visits/{visit['id']}"
    assert_invalid(api.put(url, json=change_of(visit) | {field: value}), field)
    assert api.get(url).json() == visit


@pytest.mark.parametrize("field", CHANGEABLE)
def test_a_change_needs_every_field(api, pet, field):
    visit = add_visit(api, pet, clinic="North", reason="Limping", notes="Rest for a week")
    url = f"/api/visits/{visit['id']}"
    body = change_of(visit, visited_on="2027-03-02", clinic="South")
    del body[field]
    response = api.put(url, json=body)
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert (error["type"], error["loc"][-1]) == ("missing", field)
    assert api.get(url).json() == visit


def test_limits_are_accepted(api, pet):
    add_visit(api, pet, "1990-01-01", clinic="x" * 200, reason="x" * 200, notes="x" * 5000)
    add_visit(api, pet, "2027-03-10")


def test_blank_optional_text_is_null(api, pet):
    visit = add_visit(api, pet, clinic="  ", reason="", notes=" ")
    assert (visit["clinic"], visit["reason"], visit["notes"]) == (None, None, None)
