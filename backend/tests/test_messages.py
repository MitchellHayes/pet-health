"""The words a person reads under a field that was refused."""

import pytest

REX = {"name": "Rex", "sex": "male", "breed": "Mixed"}


def message(response, field: str) -> str:
    """The one message answered, having checked which field it is about."""
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error.keys() == {"type", "loc", "msg"}
    assert error["loc"][-1] == field
    return error["msg"]


@pytest.mark.parametrize(
    ("path", "body", "field", "expected"),
    [
        ("dogs", {"sex": "male", "breed": "Mixed"}, "name", "Fill this in"),
        ("dogs", REX | {"name": "   "}, "name", "Fill this in"),
        ("dogs", REX | {"name": "x" * 101}, "name", "Use 100 characters or fewer"),
        ("dogs", REX | {"sex": "other"}, "sex", "Choose one of the options"),
        ("visits", {"visited_on": ""}, "visited_on", "Enter a date as YYYY-MM-DD"),
        ("visits", {"visited_on": "soon"}, "visited_on", "Enter a date as YYYY-MM-DD"),
        ("visits", {"visited_on": "2027-02-30"}, "visited_on", "That date doesn't exist"),
        ("weights", {"weight_lb": "heavy"}, "weight_lb", "Enter a number"),
        ("weights", {"weight_lb": 0}, "weight_lb", "Must be more than 0"),
        ("weights", {"weight_lb": 301}, "weight_lb", "Must be 300 or less"),
        (
            "care-items",
            {"kind": "med", "name": "Chew", "repeat_every": 1.5, "repeat_unit": "month"},
            "repeat_every",
            "Enter a whole number",
        ),
    ],
)
def test_messages(api, dog, path, body, field, expected):
    if path in ("visits", "care-items"):
        body = {"dog_id": dog["id"]} | body
    elif path == "weights":
        body = {"dog_id": dog["id"], "weighed_on": "2027-03-01"} | body
    assert message(api.post(f"/api/{path}", json=body), field) == expected


def test_a_date_in_the_address_is_worded_the_same_way(api):
    response = api.get("/api/care-items/1/suggested-next-due?given_on=2027-02-30")
    assert message(response, "given_on") == "That date doesn't exist"


def test_the_apps_own_messages_are_unchanged(api):
    response = api.post("/api/visits", json={"dog_id": 99, "visited_on": "2027-03-01"})
    assert message(response, "dog_id") == "That dog no longer exists"
