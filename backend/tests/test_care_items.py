from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from pet_health import care
from pet_health.db import writing
from pet_health.models import CareEvent, CareItem

GONE = {"detail": "That care item no longer exists"}
TODAY = date(2027, 3, 10)  # where the `now` fixture starts


def new_item(dog: dict, kind: str = "shot", **fields) -> dict:
    return {"dog_id": dog["id"], "kind": kind, "name": "Bordetella"} | fields


CHANGEABLE = ("name", "initial_next_due", "repeat_every", "repeat_unit", "is_rabies", "active")


def change_of(item: dict, **fields) -> dict:
    """The body of a PUT that keeps the item as it is, apart from `fields`."""
    return {name: item[name] for name in CHANGEABLE} | fields


def add_item(api, dog: dict, kind: str = "shot", **fields) -> dict:
    response = api.post("/api/care-items", json=new_item(dog, kind, **fields))
    assert response.status_code == 201
    return response.json()


def add_event(app, item: dict, given_on: date, next_due: date | None = None) -> int:
    """Logs an event straight into the database, and returns its id."""
    with app.state.sessions.begin() as session:
        event = CareEvent(
            care_item_id=item["id"],
            given_on=given_on,
            next_due_as_printed=next_due,
            created_by="a@example.com",
            created_at=datetime(2027, 3, 10, 17, tzinfo=timezone.utc),
        )
        session.add(event)
        session.flush()
        return event.id


def assert_invalid(response, field: str) -> None:
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == field


def test_crud(api, dog):
    new = new_item(dog, initial_next_due="2027-03-20", is_rabies=True)
    created = api.post("/api/care-items", json=new)
    assert created.status_code == 201
    item = created.json()
    assert item == new | {
        "id": item["id"],
        "next_due": "2027-03-20",
        "repeat_every": None,
        "repeat_unit": None,
        "active": True,
        "status": "due_soon",
        "latest_events": [],
    }
    url = f"/api/care-items/{item['id']}"

    assert api.get("/api/care-items").json() == [item]
    assert api.get(url).json() == item

    changed = api.put(url, json=change_of(item, name="Rabies", active=False))
    assert changed.status_code == 200
    assert changed.json() == item | {"name": "Rabies", "active": False}
    assert api.get(url).json() == changed.json()

    deleted = api.delete(url)
    assert deleted.status_code == 204
    assert deleted.content == b""
    for response in (api.get(url), api.put(url, json=change_of(item)), api.delete(url)):
        assert response.status_code == 404
        assert response.json() == GONE


def test_due_before_ever_given(api, dog):
    item = add_item(api, dog, initial_next_due="2027-03-20")
    assert item["next_due"] == "2027-03-20"
    assert item["status"] == "due_soon"
    assert item["latest_events"] == []


def test_no_date(shot):
    assert shot["next_due"] is None
    assert shot["status"] == "date_needed"


def test_far_date_never_given(api, dog):
    assert add_item(api, dog, initial_next_due="2027-09-01")["status"] == "not_given"


def test_last_given_is_the_first_record(api, dog):
    item = add_item(api, dog, initial_next_due="2027-08-02", last_given_on="2026-08-02")
    [event] = api.get("/api/care-events").json()
    assert event == {
        "id": event["id"],
        "care_item_id": item["id"],
        "given_on": "2026-08-02",
        "next_due_as_printed": "2027-08-02",
        "product": None,
        "lot_number": None,
        "tag_number": None,
        "duration_label": None,
        "clinic": None,
        "notes": None,
        "document_id": None,
        "document": None,
        "created_by": "a@example.com",
        "created_at": "2027-03-10T17:00:00Z",
    }
    assert item == new_item(dog) | {
        "id": item["id"],
        "initial_next_due": "2027-08-02",
        "next_due": "2027-08-02",
        "repeat_every": None,
        "repeat_unit": None,
        "is_rabies": False,
        "active": True,
        "status": "current",
        "latest_events": [event],
    }
    assert api.get(f"/api/care-items/{item['id']}").json() == item

    # What was entered is kept for when that record turns out to be a mistake.
    assert api.delete(f"/api/care-events/{event['id']}").status_code == 204
    without = api.get(f"/api/care-items/{item['id']}").json()
    assert (without["next_due"], without["status"]) == ("2027-08-02", "not_given")


@pytest.mark.parametrize(
    ("kind", "repeat"),
    [("shot", {}), ("med", {}), ("med", {"repeat_every": 1, "repeat_unit": "month"})],
)
def test_last_given_without_a_due_date_guesses_none(api, dog, kind, repeat):
    item = add_item(api, dog, kind, last_given_on="2027-03-01", **repeat)
    assert (item["initial_next_due"], item["next_due"]) == (None, None)
    assert item["status"] == "date_needed"
    [event] = item["latest_events"]
    assert (event["given_on"], event["next_due_as_printed"]) == ("2027-03-01", None)


def test_last_given_left_blank(api, dog):
    item = add_item(api, dog, initial_next_due="2027-09-01", last_given_on=None)
    assert (item["status"], item["latest_events"]) == ("not_given", [])
    assert api.get("/api/care-events").json() == []


@pytest.mark.parametrize(
    ("fields", "field", "message"),
    [
        ({"last_given_on": "2027-03-11"}, "last_given_on",
         "Enter a date from 1990-01-01 to 2027-03-10"),
        ({"last_given_on": "1989-12-31"}, "last_given_on",
         "Enter a date from 1990-01-01 to 2027-03-10"),
        ({"last_given_on": "2027-02-30"}, "last_given_on", "That date doesn't exist"),
        ({"last_given_on": "2027-03-01", "initial_next_due": "2027-03-01"},
         "initial_next_due", "Must be after the date it was last given"),
        ({"last_given_on": "2027-03-01", "initial_next_due": "2027-02-01"},
         "initial_next_due", "Must be after the date it was last given"),
    ],
)
def test_bad_last_given(api, dog, fields, field, message):
    response = api.post("/api/care-items", json=new_item(dog, **fields))
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert (error["loc"][-1], error["msg"]) == (field, message)
    assert api.get("/api/care-items").json() == api.get("/api/care-events").json() == []


def test_the_latest_last_given_is_today(api, dog):
    item = add_item(api, dog, last_given_on="2027-03-10", initial_next_due="2027-03-11")
    assert item["status"] == "due_soon"


def test_an_item_and_its_first_record_are_saved_together(app, api, dog, monkeypatch):
    def fail(session, item):
        raise RuntimeError("recalculate broke")

    monkeypatch.setattr("pet_health.api.care_items.recalculate", fail)
    client = TestClient(app, raise_server_exceptions=False, headers=api.headers)
    response = client.post("/api/care-items", json=new_item(dog, last_given_on="2027-03-01"))
    assert response.status_code == 500
    assert api.get("/api/care-items").json() == api.get("/api/care-events").json() == []


def test_changing_the_first_due_date(app, api, dog):
    item = add_item(api, dog, initial_next_due="2027-04-01")
    url = f"/api/care-items/{item['id']}"
    moved = api.put(url, json=change_of(item, initial_next_due="2027-05-01"))
    assert moved.json()["next_due"] == "2027-05-01"

    add_event(app, item, date(2027, 3, 1), date(2028, 3, 1))
    with app.state.sessions.begin() as session:
        session.get(CareItem, item["id"]).next_due = date(2028, 3, 1)
    kept = api.put(url, json=change_of(item, initial_next_due="2027-06-01"))
    assert kept.json()["initial_next_due"] == "2027-06-01"
    assert kept.json()["next_due"] == "2028-03-01"
    assert kept.json()["status"] == "current"


def test_latest_events_are_every_event_of_the_latest_day(app, api, shot):
    add_event(app, shot, date(2027, 2, 1))
    first = add_event(app, shot, date(2027, 3, 1), date(2028, 3, 1))
    second = add_event(app, shot, date(2027, 3, 1))
    add_event(app, shot, date(2027, 1, 1))  # added last, but older

    events = api.get(f"/api/care-items/{shot['id']}").json()["latest_events"]
    assert [event["id"] for event in events] == [first, second]
    assert events[0] == {
        "id": first,
        "care_item_id": shot["id"],
        "given_on": "2027-03-01",
        "next_due_as_printed": "2028-03-01",
        "product": None,
        "lot_number": None,
        "tag_number": None,
        "duration_label": None,
        "clinic": None,
        "notes": None,
        "document_id": None,
        "document": None,
        "created_by": "a@example.com",
        "created_at": "2027-03-10T17:00:00Z",
    }


@pytest.mark.parametrize("path", ["/api/care-items/{id}", "/api/care-items"])
def test_an_answer_comes_from_one_moment(app, api, dog, monkeypatch, path):
    """The other person logs a dose after the item is read, but before its events are."""
    item = add_item(api, dog, initial_next_due="2027-03-20")
    logged = []

    def latest_events(session, item_id):
        if not logged:
            with writing(app.state.sessions) as other:
                event = CareEvent(
                    care_item_id=item["id"],
                    given_on=date(2027, 3, 10),
                    next_due_as_printed=date(2028, 3, 10),
                    created_by="b@example.com",
                    created_at=datetime(2027, 3, 10, 17, tzinfo=timezone.utc),
                )
                other.add(event)
                other.flush()
                care.recalculate(other, other.get_one(CareItem, item["id"]))
                logged.append(event.id)
        return care.latest_events(session, item_id)

    def read() -> dict:
        answer = api.get(path.format(id=item["id"])).json()
        if isinstance(answer, list):
            [answer] = answer
        return answer

    monkeypatch.setattr("pet_health.api.care_items.latest_events", latest_events)

    assert read() == item
    # The dose was saved while the first answer was being read, and the next one has it.
    after = read()
    assert [event["id"] for event in after["latest_events"]] == logged
    assert after["next_due"] == "2028-03-10"


def test_status_follows_the_clock(api, dog, now):
    item = add_item(api, dog, initial_next_due="2027-03-10")
    url = f"/api/care-items/{item['id']}"
    assert api.get(url).json()["status"] == "due_soon"
    now.value = datetime.fromisoformat("2027-03-11T05:00:00+00:00")
    assert api.get(url).json()["status"] == "overdue"


@pytest.mark.parametrize(
    ("kind", "fields", "field", "message"),
    [
        ("shot", {"repeat_every": 1, "repeat_unit": "year"},
         "repeat_every", "Only meds can repeat"),
        ("shot", {"repeat_every": 1}, "repeat_every", "Only meds can repeat"),
        ("shot", {"repeat_unit": "year"}, "repeat_every", "Only meds can repeat"),
        ("med", {"repeat_every": 1}, "repeat_unit", "Set both repeat fields, or neither"),
        ("med", {"repeat_unit": "day"}, "repeat_every", "Set both repeat fields, or neither"),
        ("med", {"is_rabies": True}, "is_rabies", "Only a vaccine can be a rabies vaccine"),
        *[
            ("med", {"repeat_every": every, "repeat_unit": unit}, "repeat_every",
             f"Must be between 1 and {limit}")
            for unit, limit in (("day", 3650), ("week", 520), ("month", 120), ("year", 10))
            for every in (0, limit + 1)
        ],
    ],
)
def test_cross_field_rules(api, dog, kind, fields, field, message):
    item = add_item(api, dog, kind)
    for response in (
        api.post("/api/care-items", json=new_item(dog, kind, **fields)),
        api.put(f"/api/care-items/{item['id']}", json=change_of(item, **fields)),
    ):
        assert response.status_code == 422
        [error] = response.json()["detail"]
        assert (error["loc"][-1], error["msg"]) == (field, message)
    assert api.get("/api/care-items").json() == [item]


@pytest.mark.parametrize(("unit", "limit"), [("day", 3650), ("week", 520), ("month", 120),
                                             ("year", 10)])
def test_longest_repeats(api, dog, unit, limit):
    item = add_item(api, dog, "med", repeat_every=limit, repeat_unit=unit)
    assert (item["repeat_every"], item["repeat_unit"]) == (limit, unit)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("name", "   "),
        ("kind", "lab"),
        ("dog_id", 999),
        ("dog_id", 2**63),
        ("next_due", "2027-04-01"),
        ("initial_next_due", "2127-03-10"),
        ("repeat_unit", "fortnight"),
    ],
)
def test_bad_fields(api, dog, field, value):
    assert_invalid(api.post("/api/care-items", json=new_item(dog) | {field: value}), field)
    assert api.get("/api/care-items").json() == []


@pytest.mark.parametrize(
    ("field", "value"),
    [("kind", "shot"), ("dog_id", 1), ("next_due", "2027-04-01"),
     ("initial_next_due", "2127-03-10"), ("last_given_on", "2027-03-01")],
)
def test_bad_fields_in_a_change(api, shot, field, value):
    url = f"/api/care-items/{shot['id']}"
    assert_invalid(api.put(url, json=change_of(shot) | {field: value}), field)
    assert api.get(url).json() == shot


@pytest.mark.parametrize("field", CHANGEABLE)
def test_a_change_needs_every_field(api, dog, field):
    item = add_item(
        api, dog, "med", initial_next_due="2027-04-01", repeat_every=1, repeat_unit="month"
    )
    url = f"/api/care-items/{item['id']}"
    body = change_of(item, name="Heartworm", initial_next_due="2027-05-01")
    del body[field]
    response = api.put(url, json=body)
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert (error["type"], error["loc"][-1]) == ("missing", field)
    assert api.get(url).json() == item


def test_a_change_can_clear_the_optional_fields(api, dog):
    cleared = {"initial_next_due": None, "repeat_every": None, "repeat_unit": None}
    item = add_item(
        api, dog, "med", initial_next_due="2027-04-01", repeat_every=1, repeat_unit="month"
    )
    changed = api.put(f"/api/care-items/{item['id']}", json=change_of(item, **cleared))
    assert changed.status_code == 200
    assert changed.json() == item | cleared | {"next_due": None, "status": "date_needed"}


def test_an_overdue_first_date_is_accepted(api, dog):
    assert add_item(api, dog, initial_next_due="2027-01-01")["status"] == "overdue"


def test_latest_due_date(api, dog):
    latest = TODAY + timedelta(days=3653)
    assert add_item(api, dog, initial_next_due=str(latest))["next_due"] == str(latest)
    too_far = new_item(dog, initial_next_due=str(latest + timedelta(days=1)))
    assert_invalid(api.post("/api/care-items", json=too_far), "initial_next_due")


def test_filter_by_dog(api, dog):
    other = api.post("/api/dogs", json={"name": "Bo", "sex": "female", "breed": "Mixed"}).json()
    first = add_item(api, dog)
    second = add_item(api, other)
    assert api.get("/api/care-items", params={"dog_id": dog["id"]}).json() == [first]
    assert api.get("/api/care-items", params={"dog_id": other["id"]}).json() == [second]
    assert api.get("/api/care-items").json() == [first, second]
    assert_invalid(api.get("/api/care-items", params={"dog_id": 2**63}), "dog_id")


def suggestion(api, item_id: int, given_on: str):
    url = f"/api/care-items/{item_id}/suggested-next-due"
    return api.get(url, params={"given_on": given_on})


def test_suggestion(api, dog, shot, med):
    assert suggestion(api, med["id"], "2027-01-31").json() == {"next_due": "2027-02-28"}
    assert suggestion(api, shot["id"], "2027-01-31").json() == {"next_due": None}
    once = add_item(api, dog, "med")
    assert suggestion(api, once["id"], "2027-01-31").json() == {"next_due": None}
    unknown = suggestion(api, 999, "2027-01-31")
    assert (unknown.status_code, unknown.json()) == (404, GONE)


@pytest.mark.parametrize("given_on", ["9999-12-31", "2027-03-11", "soon"])
def test_suggestion_for_a_bad_date(api, med, given_on):
    assert_invalid(suggestion(api, med["id"], given_on), "given_on")


def test_suggestion_without_a_date(api, med):
    assert_invalid(api.get(f"/api/care-items/{med['id']}/suggested-next-due"), "given_on")


def test_delete_with_events_is_refused(app, api, shot):
    add_event(app, shot, date(2027, 3, 1))
    url = f"/api/care-items/{shot['id']}"
    response = api.delete(url)
    assert response.status_code == 409
    assert response.json() == {"detail": "This item has been logged. Stop tracking it instead."}
    assert api.get(url).status_code == 200


def test_a_name_that_is_there_is_refused(api, dog, shot):
    new = {"dog_id": dog["id"], "kind": "shot", "name": " dhpp "}
    refused = api.post("/api/care-items", json=new)
    assert refused.status_code == 409
    assert refused.json() == {"detail": "dhpp has already been added"}

    # A med may share the name, and so may another dog's vaccine.
    assert api.post("/api/care-items", json=new | {"kind": "med"}).status_code == 201
    other = api.post("/api/dogs", json={"name": "Mo", "sex": "male", "breed": "Mixed"}).json()
    assert api.post("/api/care-items", json=new | {"dog_id": other["id"]}).status_code == 201
