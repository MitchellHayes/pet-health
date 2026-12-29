"""The answer Home Assistant reads. `test_summary.py` is about the PDF."""

from datetime import datetime

import pytest
from test_care_items import add_item
from test_today import add_pet, day

from pet_health.models import CareItem


def read(api) -> list[dict]:
    response = api.get("/api/summary")
    assert response.status_code == 200
    return response.json()["pets"]


def add_weight(api, pet: dict, weighed_on: str, weight_lb: float) -> None:
    body = {"pet_id": pet["id"], "weighed_on": weighed_on, "weight_lb": weight_lb}
    assert api.post("/api/weights", json=body).status_code == 201


def test_no_pets(api):
    assert api.get("/api/summary").json() == {"pets": []}


def test_the_whole_answer_and_nothing_else(api, pet, shot):
    """An exact match, so that a clinic, note or tag number can't slip in."""
    event = {
        "care_item_id": shot["id"],
        "given_on": day(-300),
        "next_due_as_printed": day(-2),
        "clinic": "Test Clinic",
        "notes": "Private",
        "tag_number": "T-1",
    }
    assert api.post("/api/care-events", json=event).status_code == 201
    add_weight(api, pet, day(-9), 41.5)
    assert api.get("/api/summary").json() == {
        "pets": [
            {
                "id": pet["id"],
                "name": "Rex",
                "species": "dog",
                "due": [
                    {
                        "id": shot["id"],
                        "name": "DHPP",
                        "kind": "shot",
                        "due": "2027-03-08",
                        "days_left": -2,
                        "overdue": True,
                    }
                ],
                "needs_date": [],
                "latest_weight": {"weight_lb": 41.5, "weighed_on": "2027-03-01"},
            }
        ]
    }


def test_every_item_with_a_date_earliest_first(api, pet):
    add_item(api, pet, name="Later", initial_next_due=day(200))
    add_item(api, pet, name="Same day A", initial_next_due=day(4))
    add_item(api, pet, name="Same day B", kind="med", initial_next_due=day(4))
    add_item(api, pet, name="Late", initial_next_due=day(-2))
    [rex] = read(api)
    assert [item["name"] for item in rex["due"]] == ["Late", "Same day A", "Same day B", "Later"]


def test_due_today_is_not_overdue(api, pet):
    add_item(api, pet, name="Now", initial_next_due=day(0))
    [item] = read(api)[0]["due"]
    assert (item["days_left"], item["overdue"]) == (0, False)


@pytest.mark.parametrize(("moment", "days_left"), [("04:30", 0), ("05:30", -1)])
def test_days_are_counted_where_the_pets_live(api, pet, now, moment, days_left):
    """New York is 5 hours behind UTC on this date, so 04:30 is still the day before."""
    add_item(api, pet, name="Now", initial_next_due=day(0))
    now.value = datetime.fromisoformat(f"2027-03-11T{moment}:00+00:00")
    assert read(api)[0]["due"][0]["days_left"] == days_left


def test_an_item_with_no_date_needs_one(api, pet, shot):
    assert read(api) == [
        {
            "id": pet["id"],
            "name": "Rex",
            "species": "dog",
            "due": [],
            "needs_date": [{"id": shot["id"], "name": "DHPP", "kind": "shot"}],
            "latest_weight": None,
        }
    ]


def test_a_vaccine_logged_with_no_printed_date_moves_to_needs_date(api, pet):
    item = add_item(api, pet, name="DHPP", initial_next_due=day(4))
    event = {"care_item_id": item["id"], "given_on": day(0)}
    assert api.post("/api/care-events", json=event).status_code == 201
    [rex] = read(api)
    assert rex["due"] == []
    assert [each["name"] for each in rex["needs_date"]] == ["DHPP"]


def test_an_item_no_longer_tracked_is_left_out(api, pet, app):
    dated = add_item(api, pet, name="Old", initial_next_due=day(4))
    undated = add_item(api, pet, name="Older")
    with app.state.sessions.begin() as session:
        for item in (dated, undated):
            session.get(CareItem, item["id"]).active = False
    [rex] = read(api)
    assert (rex["due"], rex["needs_date"]) == ([], [])


def test_the_latest_weight_is_the_last_added_of_the_latest_day(api, pet):
    add_weight(api, pet, day(-1), 41)
    add_weight(api, pet, day(-1), 42)
    add_weight(api, pet, day(-5), 50)
    assert read(api)[0]["latest_weight"] == {"weight_lb": 42.0, "weighed_on": day(-1)}


def test_each_pet_has_its_own(api, pet):
    other = add_pet(api, "Bo")
    add_item(api, other, name="Hers", initial_next_due=day(4))
    add_weight(api, other, day(0), 20)
    rex, bo = read(api)
    assert (rex["due"], rex["latest_weight"]) == ([], None)
    assert [item["name"] for item in bo["due"]] == ["Hers"]
    assert bo["latest_weight"]["weight_lb"] == 20
