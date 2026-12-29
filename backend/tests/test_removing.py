"""Archiving a pet, and deleting for good what was archived or is no longer tracked."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from test_api_documents import png, send
from test_care_items import add_item, change_of
from test_today import add_pet, day

from pet_health.models import CareEvent, CareItem, Document, Pet, Visit, Weight


@pytest.fixture
def uploads(settings):
    return settings.data_dir / "uploads"


@pytest.fixture
def counts(app):
    def counts() -> dict[str, int]:
        with app.state.sessions() as session:
            return {
                model.__tablename__: session.scalar(select(func.count()).select_from(model))
                for model in (Pet, CareItem, CareEvent, Visit, Weight, Document)
            }

    return counts


def set_archived(api, pet: dict, archived: bool = True):
    return api.put(f"/api/pets/{pet['id']}/archived", json={"archived": archived})


def stop(api, item: dict) -> None:
    changed = api.put(f"/api/care-items/{item['id']}", json=change_of(item, active=False))
    assert changed.status_code == 200


def upload(api, pet: dict, name: str = "paper.png") -> dict:
    response = send(api, png(), name, pet["id"])
    assert response.status_code == 201, response.text
    return response.json()


def log(api, item: dict, document: dict | None = None, given_on: str | None = None) -> dict:
    body = {
        "care_item_id": item["id"],
        "given_on": given_on or day(-1),
        "document_id": document and document["id"],
    }
    response = api.post("/api/care-events", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def fill(api, pet: dict) -> None:
    """One of every record, with a file each, one file kept, and one never used."""
    item = add_item(api, pet, name="Rabies")
    log(api, item, upload(api, pet))
    visit = {"pet_id": pet["id"], "visited_on": day(-1)}
    papers = upload(api, pet)
    assert api.post("/api/visits", json=visit | {"document_id": papers["id"]}).status_code == 201
    kept = api.post("/api/visits", json=visit | {"document_id": upload(api, pet)["id"]}).json()
    assert api.delete(f"/api/visits/{kept['id']}").status_code == 204
    weight = {"pet_id": pet["id"], "weighed_on": day(-1), "weight_lb": 40}
    assert api.post("/api/weights", json=weight).status_code == 201
    upload(api, pet)


def test_an_archived_pet_is_out_of_sight_and_whole(api, pet, counts):
    other = add_pet(api, "Bo")
    add_item(api, other, name="Hers", initial_next_due=day(4))
    fill(api, pet)
    add_item(api, pet, name="Late", initial_next_due=day(-2))
    before = counts()

    answer = set_archived(api, pet)

    assert (answer.status_code, answer.json()) == (200, pet | {"archived": True})
    assert api.get("/api/pets").json() == [other]
    assert api.get("/api/pets", params={"archived": True}).json() == [pet | {"archived": True}]
    assert api.get(f"/api/pets/{pet['id']}").json() == pet | {"archived": True}
    today = api.get("/api/today").json()
    assert [each["name"] for each in today["pets"]] == ["Bo"]
    assert (today["overdue"], today["needs_date"]) == ([], [])
    assert [each["name"] for each in today["upcoming"]] == ["Hers"]
    assert [each["name"] for each in api.get("/api/summary").json()["pets"]] == ["Bo"]
    assert [each["name"] for each in api.get("/api/care-items").json()] == ["Hers"]
    assert counts() == before


def test_a_restored_pet_is_back_as_it_was(api, pet):
    add_item(api, pet, name="Late", initial_next_due=day(-2))
    before = api.get("/api/today").json()
    set_archived(api, pet)
    assert set_archived(api, pet, False).json() == pet
    assert api.get("/api/today").json() == before
    assert api.get("/api/pets", params={"archived": True}).json() == []


def test_editing_an_archived_pet_leaves_it_archived(api, pet):
    set_archived(api, pet)
    fields = ("name", "species", "color", "sex", "birth_date", "birth_date_is_estimate")
    body = {key: pet[key] for key in fields}
    changed = api.put(f"/api/pets/{pet['id']}", json=body | {"breed": "Shiba"})
    assert changed.json() == pet | {"breed": "Shiba", "archived": True}


def test_archiving_a_pet_that_is_gone(api):
    assert set_archived(api, {"id": 99}).status_code == 404


def test_the_name_of_an_archived_pet_says_where_it_is(api, pet):
    set_archived(api, pet)
    response = api.post("/api/pets", json={"name": "rex", "sex": "male", "breed": "Mixed"})
    assert response.status_code == 409
    assert response.json() == {
        "detail": "Rex is in the archive. Restore it in Settings, or use another name."
    }


def test_a_pet_is_deleted_only_from_the_archive(api, pet, counts):
    fill(api, pet)
    before = counts()
    response = api.delete(f"/api/pets/{pet['id']}")
    assert response.status_code == 409
    assert response.json() == {"detail": "Archive this pet before deleting it."}
    assert counts() == before


def test_deleting_an_archived_pet_takes_everything_of_its_own(api, pet, counts, uploads):
    other = add_pet(api, "Bo")
    fill(api, other)
    only_other = counts() | {"pets": 1}
    files = set(uploads.iterdir())
    fill(api, pet)
    set_archived(api, pet)

    assert api.delete(f"/api/pets/{pet['id']}").status_code == 204

    assert counts() == only_other
    assert set(uploads.iterdir()) == files
    assert api.get("/api/pets", params={"archived": True}).json() == []


def test_a_pet_is_deleted_whole_or_not_at_all(app, api, pet, counts, uploads, monkeypatch):
    fill(api, pet)
    set_archived(api, pet)
    before, files = counts(), set(uploads.iterdir())

    def fail(*args):
        raise RuntimeError("no")

    monkeypatch.setattr("pet_health.api.pets.delete_document", fail)
    client = TestClient(app, headers=api.headers, raise_server_exceptions=False)
    assert client.delete(f"/api/pets/{pet['id']}").status_code == 500
    assert (counts(), set(uploads.iterdir())) == (before, files)


def test_an_item_with_records_is_deleted_only_once_not_tracked(api, pet, counts):
    item = add_item(api, pet, name="Rabies")
    log(api, item)
    before = counts()
    response = api.delete(f"/api/care-items/{item['id']}")
    assert response.status_code == 409
    assert response.json() == {"detail": "This item has been logged. Stop tracking it first."}
    assert counts() == before


@pytest.mark.parametrize(("paperwork", "left"), [("keep", ["own.png", "shared.png"]),
                                                 ("delete", ["shared.png"])])
def test_deleting_an_item_takes_its_records(api, pet, counts, paperwork, left):
    item, other = add_item(api, pet, name="Rabies"), add_item(api, pet, name="DHPP")
    own, shared = upload(api, pet, "own.png"), upload(api, pet, "shared.png")
    # The same file on two of its records is still only its own.
    log(api, item, own, day(-5))
    log(api, item, own, day(-4))
    log(api, item, shared, day(-3))
    log(api, other, shared, day(-3))
    stop(api, item)

    url = f"/api/care-items/{item['id']}"
    assert api.delete(url, params={"paperwork": paperwork}).status_code == 204

    assert api.get(url).status_code == 404
    assert (counts()["care_items"], counts()["care_events"]) == (1, 1)
    files = {each["original_name"]: each for each in api.get("/api/documents").json()}
    assert sorted(files) == left
    assert files["shared.png"]["uses"] == 1
    if paperwork == "keep":
        assert files["own.png"]["kept"]


def test_the_paperwork_is_kept_unless_asked(api, pet, counts):
    item = add_item(api, pet, name="Rabies")
    log(api, item, upload(api, pet))
    stop(api, item)
    assert api.delete(f"/api/care-items/{item['id']}").status_code == 204
    assert counts()["documents"] == 1
