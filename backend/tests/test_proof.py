import json
from datetime import datetime

import pytest
from test_api_documents import png, send
from test_care_items import add_item
from test_today import add_dog, day


def add_event(api, item, given_on, **fields) -> dict:
    body = {"care_item_id": item["id"], "given_on": given_on} | fields
    response = api.post("/api/care-events", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def read(api, dog) -> dict:
    response = api.get(f"/api/dogs/{dog['id']}/vaccine-proof")
    assert response.status_code == 200, response.text
    return response.json()


def test_dog_and_day(api, dog):
    proof = read(api, dog)
    fields = ("id", "name", "sex", "breed", "birth_date", "birth_date_is_estimate")
    assert proof == {
        "dog": {field: dog[field] for field in fields},
        "tz": "America/New_York",
        "today": day(0),
        "vaccines": [],
    }


def test_today_is_where_the_dogs_live(api, dog, now):
    now.value = datetime.fromisoformat("2027-03-11T03:00:00+00:00")
    assert read(api, dog)["today"] == "2027-03-10"


def test_every_active_vaccine_is_listed(api, dog):
    """Rabies first, then by name. A gap is never hidden."""
    other = add_dog(api, "Bo")
    add_item(api, other, name="Another dog's")
    add_item(api, dog, name="lepto")
    add_event(api, add_item(api, dog, name="DHPP"), day(-400), next_due_as_printed=day(-35))
    add_event(api, add_item(api, dog, name="Lyme"), day(-10))
    add_item(api, dog, name="Bordetella", initial_next_due=day(90))
    add_item(api, dog, name="Stopped", active=False)
    add_item(api, dog, name="Heartworm", kind="med")
    rabies = add_item(api, dog, name="Rabies", is_rabies=True)
    add_event(api, rabies, day(-5), next_due_as_printed=day(360))

    vaccines = read(api, dog)["vaccines"]
    assert [(each["name"], each["status"], each["next_due"]) for each in vaccines] == [
        ("Rabies", "current", day(360)),
        ("Bordetella", "not_given", day(90)),
        ("DHPP", "overdue", day(-35)),
        ("lepto", "date_needed", None),
        ("Lyme", "date_needed", None),
    ]
    assert [len(each["events"]) for each in vaccines] == [1, 0, 1, 0, 1]


def test_all_events_of_the_latest_day(api, dog):
    rabies = add_item(api, dog, name="Rabies", is_rabies=True)
    files = [send(api, png(color), f"{color}.png", dog["id"]).json() for color in ("red", "blue")]
    add_event(api, rabies, day(-400), tag_number="OLD")
    for tag, file in zip(("T-1", "T-2"), files, strict=True):
        add_event(api, rabies, day(-5), tag_number=tag, document_id=file["id"])

    [vaccine] = read(api, dog)["vaccines"]
    assert [(event["given_on"], event["tag_number"]) for event in vaccine["events"]] == [
        (day(-5), "T-1"),
        (day(-5), "T-2"),
    ]
    found = [event["document"] for event in vaccine["events"]]
    assert [file["id"] for file in found] == [file["id"] for file in files]
    assert [file["sha256"] for file in found] == [file["sha256"] for file in files]


def test_only_rabies_has_a_tag(api, dog):
    add_event(api, add_item(api, dog, name="Lyme"), day(-5), tag_number="T-3")
    assert read(api, dog)["vaccines"][0]["events"][0]["tag_number"] is None


@pytest.mark.parametrize("private", ["SECRET", "example.com", "created_by", "clinic", "lot_number"])
def test_private_facts_are_left_out(api, dog, private):
    rabies = add_item(api, dog, name="Rabies", is_rabies=True)
    texts = ("clinic", "notes", "lot_number", "product", "duration_label")
    add_event(api, rabies, day(-5), **dict.fromkeys(texts, "SECRET"))
    assert private not in json.dumps(read(api, dog))


def test_unknown_dog(api):
    assert api.get("/api/dogs/99/vaccine-proof").status_code == 404
