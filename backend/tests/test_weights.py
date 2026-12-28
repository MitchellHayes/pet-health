import pytest

GONE = {"detail": "That weight no longer exists"}


def new_weight(dog: dict, weighed_on: str = "2027-03-01", weight_lb: float = 42.5) -> dict:
    return {"dog_id": dog["id"], "weighed_on": weighed_on, "weight_lb": weight_lb}


CHANGEABLE = ("weighed_on", "weight_lb")


def change_of(weight: dict, **fields) -> dict:
    """The body of a PUT that keeps the weight as it is, apart from `fields`."""
    return {name: weight[name] for name in CHANGEABLE} | fields


def add_weight(api, dog: dict, weighed_on: str = "2027-03-01", weight_lb: float = 42.5) -> dict:
    response = api.post("/api/weights", json=new_weight(dog, weighed_on, weight_lb))
    assert response.status_code == 201
    return response.json()


def assert_invalid(response, field: str) -> None:
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == field


def test_crud(api, dog):
    new = new_weight(dog)
    created = api.post("/api/weights", json=new)
    assert created.status_code == 201
    weight = created.json()
    assert weight == new | {"id": weight["id"]}
    url = f"/api/weights/{weight['id']}"

    assert api.get("/api/weights").json() == [weight]
    assert api.get(url).json() == weight

    changed = api.put(url, json=change_of(weight, weight_lb=43.0))
    assert changed.status_code == 200
    assert changed.json() == weight | {"weight_lb": 43.0}
    assert api.get(url).json() == changed.json()

    deleted = api.delete(url)
    assert deleted.status_code == 204
    assert deleted.content == b""
    for response in (api.get(url), api.put(url, json=change_of(weight)), api.delete(url)):
        assert response.status_code == 404
        assert response.json() == GONE


def test_newest_first(api, dog):
    middle = add_weight(api, dog, "2027-02-01")
    oldest = add_weight(api, dog, "2027-01-01")
    newest = add_weight(api, dog, "2027-03-01")
    same_day = add_weight(api, dog, "2027-02-01", 43.0)
    assert api.get("/api/weights").json() == [newest, same_day, middle, oldest]


def test_filter_by_dog(api, dog):
    other = api.post("/api/dogs", json={"name": "Bo", "sex": "female", "breed": "Mixed"}).json()
    mine = add_weight(api, dog, "2027-03-01")
    theirs = add_weight(api, other, "2027-02-01")

    def listed(**params):
        return api.get("/api/weights", params=params).json()

    assert listed() == [mine, theirs]
    assert listed(dog_id=dog["id"]) == [mine]
    assert listed(dog_id=other["id"]) == [theirs]
    assert_invalid(api.get("/api/weights", params={"dog_id": 2**63}), "dog_id")


BAD_FIELDS = [
    ("weighed_on", "2027-03-11"),
    ("weighed_on", "1989-12-31"),
    ("weighed_on", None),
    ("weight_lb", 0),
    ("weight_lb", -1),
    ("weight_lb", 300.1),
    ("weight_lb", "heavy"),
    ("weight_lb", None),
]


@pytest.mark.parametrize(("field", "value"), [*BAD_FIELDS, ("dog_id", 999), ("dog_id", 2**63)])
def test_bad_fields(api, dog, field, value):
    body = new_weight(dog) | {field: value}
    assert_invalid(api.post("/api/weights", json=body), field)
    assert api.get("/api/weights").json() == []


def test_date_is_required(api, dog):
    body = {"dog_id": dog["id"], "weight_lb": 42.5}
    assert_invalid(api.post("/api/weights", json=body), "weighed_on")


@pytest.mark.parametrize(("field", "value"), [*BAD_FIELDS, ("dog_id", 1)])
def test_bad_fields_in_a_change(api, dog, field, value):
    weight = add_weight(api, dog)
    url = f"/api/weights/{weight['id']}"
    assert_invalid(api.put(url, json=change_of(weight) | {field: value}), field)
    assert api.get(url).json() == weight


@pytest.mark.parametrize("field", CHANGEABLE)
def test_a_change_needs_every_field(api, dog, field):
    weight = add_weight(api, dog)
    url = f"/api/weights/{weight['id']}"
    body = change_of(weight, weighed_on="2027-03-02", weight_lb=43.0)
    del body[field]
    response = api.put(url, json=body)
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert (error["type"], error["loc"][-1]) == ("missing", field)
    assert api.get(url).json() == weight


@pytest.mark.parametrize("value", ["NaN", "Infinity", "-Infinity"])
def test_weight_that_is_not_a_number(api, dog, value):
    """These aren't JSON, but Python's parser takes them, so `json=` can't send them."""
    body = f'{{"dog_id": {dog["id"]}, "weighed_on": "2027-03-01", "weight_lb": {value}}}'
    response = api.post(
        "/api/weights", content=body, headers={"Content-Type": "application/json"}
    )
    assert_invalid(response, "weight_lb")
    assert api.get("/api/weights").json() == []


@pytest.mark.parametrize("value", [300, 12.4])
def test_accepted_weights_are_returned_exactly(api, dog, value):
    weight = add_weight(api, dog, weight_lb=value)
    assert weight["weight_lb"] == value
    assert api.get(f"/api/weights/{weight['id']}").json()["weight_lb"] == value


def test_date_limits_are_accepted(api, dog):
    add_weight(api, dog, "1990-01-01")
    add_weight(api, dog, "2027-03-10")
