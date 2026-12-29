from datetime import date, datetime, timedelta

import pytest
from test_care_items import add_item

TODAY = date(2027, 3, 10)  # where the `now` fixture starts


def day(days: int) -> str:
    return str(TODAY + timedelta(days=days))


def read(api) -> dict:
    response = api.get("/api/today")
    assert response.status_code == 200
    return response.json()


def names(entries: list[dict]) -> list[str]:
    return [entry["name"] for entry in entries]


def add_pet(api, name: str) -> dict:
    response = api.post("/api/pets", json={"name": name, "sex": "female", "breed": "Mixed"})
    assert response.status_code == 201
    return response.json()


def test_today_empty(api):
    assert read(api) == {
        "today": "2027-03-10",
        "headline": "Nothing to track yet",
        "headline_late": None,
        "headline_next": None,
        "pets": [],
        "overdue": [],
        "needs_date": [],
        "upcoming": [],
        "next_later": None,
    }


def test_today_lists(api, pet):
    add_item(api, pet, name="Late", initial_next_due=day(-2))
    add_item(api, pet, name="Unknown")
    add_item(api, pet, name="Soon", initial_next_due=day(4))
    add_item(api, pet, name="Much later", initial_next_due=day(200))
    given = add_item(api, pet, name="Later")
    body = {"care_item_id": given["id"], "given_on": day(0), "next_due_as_printed": day(100)}
    assert api.post("/api/care-events", json=body).status_code == 201
    add_item(api, pet, name="Stopped", initial_next_due=day(-9), active=False)

    answer = read(api)
    assert answer["headline"] == "Rex's Late is 2 days late"
    assert answer["headline_late"] == "2 days late"
    assert answer["headline_next"] is None
    assert names(answer["overdue"]) == ["Late"]
    assert names(answer["needs_date"]) == ["Unknown"]
    assert names(answer["upcoming"]) == ["Soon"]
    assert answer["next_later"]["name"] == "Later"
    assert "Stopped" not in str(answer)
    # "Later" has been given and is current; "Soon" and "Much later" never have.
    assert answer["pets"] == [
        {"id": pet["id"], "name": "Rex", "species": "dog", "color": "gray", "breed": "Mixed",
         "shots_ok": 1, "shots_total": 5,
         "vaccines": ["current", "overdue", "missing", "missing", "missing"]}
    ]
    [late] = answer["overdue"]
    assert late == {
        "species": "dog",
        "kind": "shot",
        "name": "Late",
        "due": day(-2),
        "days": -2,
        "items": [
            {"id": late["items"][0]["id"], "pet_id": pet["id"], "pet_name": "Rex",
             "suggested_next_due": None, "given_today": False, "latest_event_id": None}
        ],
    }
    [unknown] = answer["needs_date"]
    assert (unknown["due"], unknown["days"]) == (None, None)


def test_one_entry_for_two_pets(api, pet):
    other = add_pet(api, "Bo")
    monthly = {"repeat_every": 1, "repeat_unit": "month", "initial_next_due": day(0)}
    first = add_item(api, pet, "med", name="Chew", **monthly)
    second = add_item(api, other, "med", name="chew", **monthly)

    answer = read(api)
    assert answer["headline"] == "Both dogs' Chew is due today"
    [entry] = answer["upcoming"]
    assert entry["items"] == [
        {"id": first["id"], "pet_id": pet["id"], "pet_name": "Rex",
         "suggested_next_due": "2027-04-10", "given_today": False, "latest_event_id": None},
        {"id": second["id"], "pet_id": other["id"], "pet_name": "Bo",
         "suggested_next_due": "2027-04-10", "given_today": False, "latest_event_id": None},
    ]
    assert [(each["name"], each["shots_ok"], each["shots_total"]) for each in answer["pets"]] == [
        ("Rex", 0, 0),
        ("Bo", 0, 0),
    ]


def test_different_repeats_do_not_share(api, pet):
    """A week and seven days suggest the same date, but are not the same repeat."""
    due = {"name": "Chew", "initial_next_due": day(3)}
    add_item(api, pet, "med", repeat_every=1, repeat_unit="week", **due)
    add_item(api, add_pet(api, "Bo"), "med", repeat_every=7, repeat_unit="day", **due)
    assert [len(entry["items"]) for entry in read(api)["upcoming"]] == [1, 1]


def test_day_30_and_31(api, pet):
    add_item(api, pet, name="Thirty-one", initial_next_due=day(31))
    add_item(api, pet, name="Thirty", initial_next_due=day(30))
    answer = read(api)
    assert names(answer["upcoming"]) == ["Thirty"]
    assert answer["next_later"]["name"] == "Thirty-one"
    assert answer["next_later"]["days"] == 31


def test_two_events_on_one_day(api, shot):
    for next_due in (day(20), day(10)):
        body = {"care_item_id": shot["id"], "given_on": day(0), "next_due_as_printed": next_due}
        assert api.post("/api/care-events", json=body).status_code == 201
    [entry] = read(api)["upcoming"]
    assert (entry["due"], entry["days"]) == (day(10), 10)


def test_midnight(api, pet, now):
    add_item(api, pet, initial_next_due="2027-03-10")
    now.value = datetime.fromisoformat("2027-03-10T23:59:59-05:00")
    before = read(api)
    assert before["today"] == "2027-03-10"
    assert before["overdue"] == []
    assert before["upcoming"][0]["days"] == 0

    now.value += timedelta(seconds=1)
    after = read(api)
    assert after["today"] == "2027-03-11"
    assert after["upcoming"] == []
    assert after["overdue"][0]["days"] == -1


def test_suggestion_only_for_repeating_meds(api, pet):
    add_item(api, pet, name="A shot", initial_next_due=day(1))
    add_item(api, pet, "med", name="B once", initial_next_due=day(2))
    add_item(
        api, pet, "med", name="C weekly", initial_next_due=day(3),
        repeat_every=2, repeat_unit="week",
    )
    suggested = [entry["items"][0]["suggested_next_due"] for entry in read(api)["upcoming"]]
    assert suggested == [None, None, day(14)]


def test_no_private_details(api, shot):
    private = {
        "clinic": "Private Clinic",
        "notes": "Private note",
        "tag_number": "TAG-12345",
    }
    body = {"care_item_id": shot["id"], "given_on": day(0), "next_due_as_printed": day(10)}
    assert api.post("/api/care-events", json=body | private).status_code == 201
    response = api.get("/api/today")
    assert names(response.json()["upcoming"]) == ["DHPP"]
    for detail in (*private, *private.values(), "email", "a@example.com"):
        assert detail not in response.text
    # Of the event itself, only its id.
    [item] = response.json()["upcoming"][0]["items"]
    assert set(item) == {
        "id", "pet_id", "pet_name", "suggested_next_due", "given_today", "latest_event_id"
    }


def log(api, item: dict, given_on: str, next_due: str | None) -> int:
    body = {"care_item_id": item["id"], "given_on": given_on, "next_due_as_printed": next_due}
    response = api.post("/api/care-events", json=body)
    assert response.status_code == 201
    return response.json()["id"]


def given(api) -> list[list[tuple[str, bool]]]:
    return [
        [(item["pet_name"], item["given_today"]) for item in entry["items"]]
        for entry in read(api)["upcoming"]
    ]


def test_given_today_is_never_mixed_in_one_entry(api, pet):
    daily = {"name": "Chew", "repeat_every": 1, "repeat_unit": "day", "initial_next_due": day(1)}
    first = add_item(api, pet, "med", **daily)
    second = add_item(api, add_pet(api, "Bo"), "med", **daily)
    assert given(api) == [[("Rex", False), ("Bo", False)]]

    # Its due date stays the same, so only this tells the two pets apart.
    log(api, first, day(0), day(1))
    assert given(api) == [[("Rex", True)], [("Bo", False)]]

    log(api, second, day(0), day(1))
    assert given(api) == [[("Rex", True), ("Bo", True)]]


def test_given_today_means_an_event_dated_today(api, pet, now):
    item = add_item(api, pet, "med", name="Chew", repeat_every=1, repeat_unit="week")
    log(api, item, day(-1), day(6))
    assert given(api) == [[("Rex", False)]]

    log(api, item, day(0), day(7))
    assert given(api) == [[("Rex", True)]]

    now.value += timedelta(days=1)
    assert given(api) == [[("Rex", False)]]


def test_latest_event_id(api, shot):
    def latest() -> int | None:
        [entry] = read(api)["needs_date"]
        [item] = entry["items"]
        return item["latest_event_id"]

    assert latest() is None
    first = log(api, shot, day(-10), None)
    assert latest() == first
    # Added later, but given earlier.
    log(api, shot, day(-20), None)
    assert latest() == first
    second = log(api, shot, day(-10), None)
    assert latest() == second


def test_undated_meds_of_two_pets_share_an_entry(api, pet):
    other = add_pet(api, "Bo")
    monthly = {"name": "Chew", "repeat_every": 1, "repeat_unit": "month"}
    first = add_item(api, pet, "med", **monthly)
    second = add_item(api, other, "med", **monthly)
    # That one has been given and the other hasn't doesn't part them.
    event = log(api, second, day(-10), None)

    [entry] = read(api)["needs_date"]
    assert [(item["id"], item["latest_event_id"]) for item in entry["items"]] == [
        (first["id"], None),
        (second["id"], event),
    ]


@pytest.mark.parametrize("never_given", [False, True])
def test_a_missing_record_shows_though_nothing_is_due(api, pet, never_given):
    add_pet(api, "Mo")
    new = {"pet_id": pet["id"], "kind": "shot", "name": "Rabies", "initial_next_due": "2028-03-01"}
    given = {} if never_given else {"last_given_on": "2027-03-01"}
    assert api.post("/api/care-items", json=new | given).status_code == 201
    answer = read(api)
    assert answer["headline"] == "Nothing due until March 1, 2028"
    assert answer["headline_next"] == "Then it's Rabies for Rex."
    # The date alone doesn't make it current, and nothing at all is tracked for the second pet.
    expected = [["missing" if never_given else "current"], []]
    assert [each["vaccines"] for each in answer["pets"]] == expected


def test_a_dog_and_a_cat_never_share_a_med(api, pet):
    """Some meds for dogs are toxic to cats, and one tap logs all of an entry."""
    cat = {"name": "Bo", "species": "cat", "sex": "female"}
    cat = api.post("/api/pets", json=cat).json()
    other = add_pet(api, "Max")
    monthly = {"repeat_every": 1, "repeat_unit": "month", "initial_next_due": day(4)}
    for each in (pet, cat, other):
        add_item(api, each, "med", name="Flea drops", **monthly)

    answer = read(api)
    entries = [
        (each["species"], [item["pet_name"] for item in each["items"]])
        for each in answer["upcoming"]
    ]
    assert entries == [("dog", ["Rex", "Max"]), ("cat", ["Bo"])]
    assert answer["headline_next"] == "Then it's Flea drops for both dogs and Flea drops for Bo."
