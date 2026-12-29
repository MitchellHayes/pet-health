import threading

import pytest
from fastapi.testclient import TestClient

from pet_health.access.middleware import API_VERSION, VERSION_HEADER

GONE = {"detail": "That record no longer exists"}
TOO_EARLY = "Must be after the date it was given"


def new_event(item: dict, given_on: str = "2027-03-01", **fields) -> dict:
    return {"care_item_id": item["id"], "given_on": given_on} | fields


CHANGEABLE = (
    "given_on", "next_due_as_printed", "product", "lot_number", "tag_number",
    "duration_label", "clinic", "notes", "document_id",
)


def change_of(event: dict, **fields) -> dict:
    """The body of a PUT that keeps the event as it is, apart from `fields`."""
    return {name: event[name] for name in CHANGEABLE} | fields


def add_event(api, item: dict, given_on: str = "2027-03-01", **fields) -> dict:
    response = api.post("/api/care-events", json=new_event(item, given_on, **fields))
    assert response.status_code == 201
    return response.json()


def read_item(api, item: dict) -> dict:
    response = api.get(f"/api/care-items/{item['id']}")
    assert response.status_code == 200
    return response.json()


def assert_invalid(response, field: str) -> None:
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == field


def test_crud(api, shot, make_token, now):
    new = new_event(
        shot, next_due_as_printed="2028-03-01", product="Vanguard", lot_number="L1",
        tag_number="T1", duration_label="1 year", clinic="North", notes="Sore leg",
    )
    created = api.post("/api/care-events", json=new)
    assert created.status_code == 201
    event = created.json()
    assert event == new | {
        "id": event["id"],
        "document_id": None,
        "document": None,
        "created_by": "a@example.com",
        "created_at": "2027-03-10T17:00:00Z",
    }
    url = f"/api/care-events/{event['id']}"

    assert api.get("/api/care-events").json() == [event]
    assert api.get(url).json() == event

    # Someone else edits it later: who logged it, and when, stay as they were.
    now.value = now.value.replace(day=11)
    other = {"Cf-Access-Jwt-Assertion": make_token(email="b@example.com")}
    changed = api.put(url, json=change_of(event, clinic="South"), headers=other)
    assert changed.status_code == 200
    assert changed.json() == event | {"clinic": "South"}
    assert api.get(url).json() == changed.json()

    deleted = api.delete(url)
    assert deleted.status_code == 204
    assert deleted.content == b""
    for response in (api.get(url), api.put(url, json=change_of(event)), api.delete(url)):
        assert response.status_code == 404
        assert response.json() == GONE


def test_event_sets_the_due_date(api, shot):
    add_event(api, shot, next_due_as_printed="2030-03-01")
    item = read_item(api, shot)
    assert item["next_due"] == "2030-03-01"
    assert item["status"] == "current"


def test_shot_without_a_printed_date(api, pet):
    new = {"pet_id": pet["id"], "kind": "shot", "name": "Rabies"}
    shot = api.post("/api/care-items", json=new | {"initial_next_due": "2027-04-01"}).json()
    event = add_event(api, shot, duration_label="3 years")
    assert event["next_due_as_printed"] is None
    item = read_item(api, shot)
    assert item["next_due"] is None
    assert item["status"] == "date_needed"


def test_med_date_is_never_filled_in(api, med):
    assert add_event(api, med)["next_due_as_printed"] is None
    item = read_item(api, med)
    assert item["next_due"] is None
    assert item["status"] == "date_needed"


def test_older_event_changes_nothing(api, shot):
    add_event(api, shot, next_due_as_printed="2028-03-01")
    add_event(api, shot, "2026-03-01", next_due_as_printed="2027-03-01")
    assert read_item(api, shot)["next_due"] == "2028-03-01"


def test_two_events_on_one_day(api, shot):
    def add(due, clinic):
        body = {"care_item_id": shot["id"], "given_on": "2027-03-01",
                "next_due_as_printed": due, "clinic": clinic}
        return api.post("/api/care-events", json=body).json()

    first, second = add("2028-03-01", "North"), add("2030-03-01", "South")
    item = api.get(f"/api/care-items/{shot['id']}").json()
    assert item["latest_events"] == [first, second]
    assert item["next_due"] == "2028-03-01"

    listed = api.get(f"/api/care-events?care_item_id={shot['id']}").json()
    assert listed == [second, first]

    assert api.delete(f"/api/care-events/{first['id']}").status_code == 204
    item = api.get(f"/api/care-items/{shot['id']}").json()
    assert item["latest_events"] == [second]
    assert item["next_due"] == "2030-03-01"


@pytest.mark.parametrize("dates", [("2028-03-01", None), (None, "2028-03-01")])
def test_two_events_on_one_day_with_one_date(api, shot, dates):
    events = [add_event(api, shot, next_due_as_printed=due) for due in dates]
    assert [event["next_due_as_printed"] for event in events] == list(dates)
    item = read_item(api, shot)
    assert item["latest_events"] == events
    assert item["next_due"] == "2028-03-01"


def test_editing_dates_moves_the_due_date(api, shot):
    january = add_event(api, shot, "2027-01-05", next_due_as_printed="2028-01-05")
    add_event(api, shot, "2027-02-05", next_due_as_printed="2028-02-05")
    url = f"/api/care-events/{january['id']}"
    assert read_item(api, shot)["next_due"] == "2028-02-05"

    assert api.put(url, json=change_of(january, given_on="2027-03-05")).status_code == 200
    assert read_item(api, shot)["next_due"] == "2028-01-05"

    assert api.put(url, json=change_of(january)).status_code == 200
    assert read_item(api, shot)["next_due"] == "2028-02-05"


def test_undo_returns_to_the_first_due_date(api, pet):
    new = {"pet_id": pet["id"], "kind": "shot", "name": "Rabies"}
    shot = api.post("/api/care-items", json=new | {"initial_next_due": "2027-04-01"}).json()
    event = add_event(api, shot, next_due_as_printed="2030-03-01")
    assert read_item(api, shot)["next_due"] == "2030-03-01"

    assert api.delete(f"/api/care-events/{event['id']}").status_code == 204
    item = read_item(api, shot)
    assert item["next_due"] == "2027-04-01"
    assert item["latest_events"] == []


BAD_FIELDS = [
    ("given_on", "2027-03-11"),
    ("given_on", "1989-12-31"),
    ("next_due_as_printed", "2027-03-01"),
    ("next_due_as_printed", "2027-02-28"),
    ("next_due_as_printed", "2127-03-10"),
    ("created_by", "b@example.com"),
    ("created_at", "2027-03-01T00:00:00Z"),
    ("document_id", 1),
]


@pytest.mark.parametrize(
    ("field", "value"), [*BAD_FIELDS, ("care_item_id", 999), ("care_item_id", 2**63)]
)
def test_bad_fields(api, shot, field, value):
    body = new_event(shot) | {field: value}
    assert_invalid(api.post("/api/care-events", json=body), field)
    assert api.get("/api/care-events").json() == []
    assert read_item(api, shot) == shot


@pytest.mark.parametrize(("field", "value"), [*BAD_FIELDS, ("care_item_id", 1)])
def test_bad_fields_in_a_change(api, shot, field, value):
    event = add_event(api, shot, next_due_as_printed="2028-03-01")
    item = read_item(api, shot)
    url = f"/api/care-events/{event['id']}"
    assert_invalid(api.put(url, json=change_of(event) | {field: value}), field)
    assert api.get(url).json() == event
    assert read_item(api, shot) == item


@pytest.mark.parametrize("field", CHANGEABLE)
def test_a_change_needs_every_field(api, shot, field):
    event = add_event(
        api, shot, next_due_as_printed="2028-03-01", product="Vanguard", lot_number="L1",
        tag_number="T1", duration_label="1 year", clinic="North", notes="Sore leg",
    )
    item = read_item(api, shot)
    url = f"/api/care-events/{event['id']}"
    body = change_of(event, given_on="2027-03-02", next_due_as_printed="2028-03-02")
    del body[field]
    response = api.put(url, json=body)
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert (error["type"], error["loc"][-1]) == ("missing", field)
    assert api.get(url).json() == event
    # A due date lost here would mean a missed dose.
    assert item["next_due"] == "2028-03-01"
    assert read_item(api, shot) == item


def test_a_change_can_clear_the_optional_fields(api, shot):
    event = add_event(api, shot, next_due_as_printed="2028-03-01", clinic="North")
    cleared = dict.fromkeys(CHANGEABLE[1:])
    changed = api.put(f"/api/care-events/{event['id']}", json=change_of(event, **cleared))
    assert changed.status_code == 200
    assert changed.json() == event | cleared
    assert read_item(api, shot)["next_due"] is None


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        ("next_due_as_printed", "2027-03-01", TOO_EARLY),
        ("next_due_as_printed", "2027-02-28", TOO_EARLY),
        ("care_item_id", 999, "That care item no longer exists"),
    ],
)
def test_error_messages(api, shot, field, value, message):
    response = api.post("/api/care-events", json=new_event(shot) | {field: value})
    [error] = response.json()["detail"]
    assert (error["loc"][-1], error["msg"]) == (field, message)


def test_date_limits_are_accepted(api, shot):
    add_event(api, shot, "1990-01-01", next_due_as_printed="1990-01-02")
    # Today, and ten years ahead of it.
    add_event(api, shot, "2027-03-10", next_due_as_printed="2037-03-10")


@pytest.mark.parametrize(("field", "limit"), [("clinic", 200), ("notes", 5000)])
def test_length_limits(api, shot, field, limit):
    assert add_event(api, shot, **{field: "x" * limit})[field] == "x" * limit
    too_long = new_event(shot, **{field: "x" * (limit + 1)})
    assert_invalid(api.post("/api/care-events", json=too_long), field)


def test_blank_optional_text_is_null(api, shot):
    event = add_event(api, shot, clinic="  ")
    assert event["clinic"] is None
    assert api.get(f"/api/care-events/{event['id']}").json()["clinic"] is None


def test_filters(api, shot):
    other = api.post("/api/pets", json={"name": "Bo", "sex": "female", "breed": "Mixed"}).json()
    new = {"pet_id": other["id"], "kind": "shot", "name": "DHPP"}
    others_shot = api.post("/api/care-items", json=new).json()
    new = {"pet_id": shot["pet_id"], "kind": "shot", "name": "Rabies"}
    second_shot = api.post("/api/care-items", json=new).json()

    newest = add_event(api, shot, "2027-03-01")
    theirs = add_event(api, others_shot, "2027-02-01")
    oldest = add_event(api, second_shot, "2027-01-01")

    def listed(**params):
        return api.get("/api/care-events", params=params).json()

    assert listed() == [newest, theirs, oldest]
    assert listed(pet_id=shot["pet_id"]) == [newest, oldest]
    assert listed(pet_id=other["id"]) == [theirs]
    assert listed(care_item_id=second_shot["id"]) == [oldest]
    assert listed(pet_id=other["id"], care_item_id=shot["id"]) == []
    for name in ("pet_id", "care_item_id"):
        assert_invalid(api.get("/api/care-events", params={name: 2**63}), name)


def test_two_people_at_once(app, api, med, make_token, settings_values):
    # The fixtures' requests have already fetched the keys. That matters: the key cache's
    # asyncio lock can't be shared between the threads' event loops while contended.
    headers = {
        "Cf-Access-Jwt-Assertion": make_token(),
        "Origin": settings_values["app_origin"],
        VERSION_HEADER: API_VERSION,
    }
    due_dates = [f"2027-04-0{day}" for day in range(1, 9)]
    barrier = threading.Barrier(len(due_dates), timeout=10)
    statuses: dict[str, int] = {}

    def log(due: str) -> None:
        client = TestClient(app, headers=headers)
        barrier.wait()
        body = new_event(med, next_due_as_printed=due)
        statuses[due] = client.post("/api/care-events", json=body).status_code

    threads = [threading.Thread(target=log, args=(due,)) for due in due_dates]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    # A thread that failed has no entry, so this catches it too.
    assert statuses == dict.fromkeys(due_dates, 201)
    assert len(api.get("/api/care-events").json()) == 8
    assert read_item(api, med)["next_due"] == "2027-04-01"


def test_failure_saves_nothing(app, api, shot, monkeypatch):
    def fail(session, item):
        raise RuntimeError("recalculate broke")

    monkeypatch.setattr("pet_health.api.care_events.recalculate", fail)
    client = TestClient(app, raise_server_exceptions=False, headers=api.headers)

    response = client.post("/api/care-events", json=new_event(shot))

    assert response.status_code == 500
    assert api.get("/api/care-events").json() == []


def test_a_dose_the_user_has_not_seen_refuses_theirs(api, med):
    first = add_event(api, med, seen_ids=[])
    add_event(api, med, "2027-02-01")

    refused = api.post("/api/care-events", json=new_event(med, seen_ids=[]))
    assert refused.status_code == 409
    assert refused.json() == {"detail": "Something else is already logged for that day"}
    assert len(api.get("/api/care-events").json()) == 2

    # Once it has been seen, a second record is a choice. Another day never matters.
    second = add_event(api, med, seen_ids=[first["id"]])
    assert api.post(
        "/api/care-events", json=new_event(med, seen_ids=[second["id"]])
    ).status_code == 409
    add_event(api, med, "2027-03-02", seen_ids=[])


def test_another_items_dose_does_not_refuse(api, med, shot):
    add_event(api, shot)
    add_event(api, med, seen_ids=[])


def test_two_phones_at_once_log_one_dose(app, api, med):
    count = 8
    barrier = threading.Barrier(count, timeout=10)
    statuses: list[int] = []

    def log() -> None:
        client = TestClient(app, headers=dict(api.headers))
        barrier.wait()
        body = new_event(med, seen_ids=[])
        statuses.append(client.post("/api/care-events", json=body).status_code)

    threads = [threading.Thread(target=log) for _ in range(count)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(statuses) == [201] + [409] * (count - 1)
    assert len(api.get("/api/care-events").json()) == 1


@pytest.mark.parametrize("path", ["care-items", "care-events", "visits", "weights", "documents"])
def test_an_unknown_filter_is_refused(api, path):
    """Ignored, it would answer with the records of every pet."""
    assert api.get(f"/api/{path}", params={"pet_id": 1}).status_code == 200
    for name in ("dog_id", "pet"):
        assert_invalid(api.get(f"/api/{path}", params={name: 1}), name)
