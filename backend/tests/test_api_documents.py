import io
import os
from datetime import timedelta
from urllib.parse import unquote

import pytest
from PIL import Image
from sqlalchemy import text

from pet_health.api import documents as api_documents
from pet_health.documents import store

LIMIT = 25 * 1024 * 1024
GONE = {"detail": "That file no longer exists"}


def png(color="red") -> bytes:
    file = io.BytesIO()
    Image.new("RGB", (80, 40), color).save(file, "PNG")
    return file.getvalue()


@pytest.fixture
def uploads(settings):
    return settings.data_dir / "uploads"


@pytest.fixture
def upload(api, dog):
    def upload(content=None, name="rabies.pdf", dog_id=dog["id"]) -> dict:
        response = send(api, png() if content is None else content, name, dog_id)
        assert response.status_code == 201, response.text
        return response.json()

    return upload


@pytest.fixture
def other_dog(api) -> dict:
    return api.post("/api/dogs", json={"name": "Bo", "sex": "female", "breed": "Mixed"}).json()


def send(api, content, name="rabies.pdf", dog_id=1, **options):
    params = {"dog_id": dog_id, "name": name}
    return api.post("/api/documents", params=params, content=content, **options)


@pytest.fixture
def record(api, dog, shot):
    """Adds an event or a visit with a document, and says where it is."""

    def record(kind: str, document_id: int | None) -> str:
        body = {
            "care-events": {"care_item_id": shot["id"], "given_on": "2027-03-01"},
            "visits": {"dog_id": dog["id"], "visited_on": "2027-03-01"},
        }[kind]
        response = api.post(f"/api/{kind}", json=body | {"document_id": document_id})
        assert response.status_code == 201, response.text
        return f"/api/{kind}/{response.json()['id']}"

    return record


both_kinds = pytest.mark.parametrize("kind", ["care-events", "visits"])


def change(api, url: str, **fields):
    row = api.get(url).json()
    fixed = {"id", "dog_id", "care_item_id", "created_by", "created_at", "document"}
    return api.put(url, json={k: v for k, v in row.items() if k not in fixed} | fields)


def exists(api, uploads, document: dict) -> bool:
    """Whether it is there, making sure that its row and its files agree."""
    status = api.get(f"/api/documents/{document['id']}").status_code
    count = len(list(uploads.iterdir()))
    with_files = api.get(f"/api/documents/{document['id']}/file").status_code
    assert status == with_files
    assert (status, count > 0) in ((200, True), (404, False), (404, True))
    return status == 200


def test_upload_and_read_back(api, dog, upload, uploads):
    document = upload()

    assert document == {
        "id": document["id"],
        "dog_id": dog["id"],
        "original_name": "rabies.pdf",
        "mime_type": "image/png",
        "size": len(png()),
        "sha256": document["sha256"],
        "pages": 1,
        "images": 1,
        "kept": False,
        "uses": 0,
        "created_at": "2027-03-10T17:00:00Z",
    }
    url = f"/api/documents/{document['id']}"
    assert api.get(url).json() == document
    assert len(list(uploads.iterdir())) == 1  # the temporary copy is gone

    original = api.get(f"{url}/file")
    assert original.content == png()
    # What it is comes from its contents, not from the name.
    assert original.headers["content-type"] == "image/png"
    page = api.get(f"{url}/pages/1")
    assert page.headers["content-type"] == "image/jpeg"
    assert page.content.startswith(b"\xff\xd8\xff")
    for response in (original, page):
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["cache-control"] == "private, no-store"


@pytest.mark.parametrize(
    "name", ['a"b.pdf', "a\r\nSet-Cookie: x=1.pdf", "Zoë 犬.pdf", "a/../b;c.pdf", "%22.pdf"]
)
def test_awkward_names_are_safe_in_the_header(api, upload, name):
    document = upload(name=name)

    response = api.get(f"/api/documents/{document['id']}/file")

    assert document["original_name"] == name
    header = response.headers["content-disposition"]
    assert header.startswith("attachment; ")
    assert unquote(header.partition("''")[2]) == name
    assert "\n" not in header and "set-cookie" not in response.headers


@pytest.mark.parametrize("name", ["", "  ", "x" * 256])
def test_bad_names_are_refused(api, dog, name):
    response = send(api, png(), name)
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == "name"


@pytest.mark.parametrize("path", ["", "/file", "/pages/1"])
def test_unknown_document(api, path):
    response = api.get(f"/api/documents/999{path}")
    assert (response.status_code, response.json()) == (404, GONE)
    assert api.delete("/api/documents/999").json() == GONE


@pytest.mark.parametrize("page", [0, -1, 2, 2**70])
def test_page_without_an_image(api, upload, page):
    assert api.get(f"/api/documents/{upload()['id']}/pages/{page}").status_code == 404


def test_files_missing_from_the_disk(api, upload, uploads):
    document = upload()
    (folder,) = uploads.iterdir()
    for file in folder.iterdir():
        file.unlink()

    for path in ("file", "pages/1"):
        assert api.get(f"/api/documents/{document['id']}/{path}").status_code == 404


def test_refused_file(api, dog, uploads):
    response = send(api, b"<!doctype html><script>alert(1)</script>")

    assert response.status_code == 415
    assert response.json() == {"detail": "Use a PDF, JPEG, PNG or HEIC file"}
    assert list(uploads.iterdir()) == []


def chunks(content: bytes):
    """Sent in pieces, so there is no Content-Length."""
    for start in range(0, len(content), 2**20):
        yield content[start : start + 2**20]


@pytest.mark.parametrize("in_pieces", [False, True])
def test_size_limit(api, dog, uploads, in_pieces):
    # A PNG may have anything after its end.
    exact = png().ljust(LIMIT, b"\0")

    accepted = send(api, chunks(exact) if in_pieces else exact)
    refused = send(api, chunks(exact + b"\0") if in_pieces else exact + b"\0")

    assert accepted.json()["size"] == LIMIT
    assert refused.status_code == 413
    assert refused.json() == {"detail": "Files can be up to 25 MB"}
    assert len(list(uploads.iterdir())) == 1


def test_size_limit_with_a_dishonest_length(api, dog, uploads):
    response = send(api, chunks(bytes(LIMIT + 1)), headers={"Content-Length": "10"})

    assert response.status_code == 413
    assert list(uploads.iterdir()) == []


def test_unknown_dog(api, uploads):
    response = send(api, png(), dog_id=999)
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == "dog_id"
    assert list(uploads.iterdir()) == []


def test_only_signed_in_people_from_the_app_can_use_it(api, client, upload, settings):
    url = f"/api/documents/{upload()['id']}"
    token = {"Authorization": f"Bearer {settings.ha_token}"}
    for headers in ({}, token):
        for path in ("", "/file", "/pages/1"):
            response = client.get(url + path, headers=headers)
            assert response.status_code == 401
            assert response.headers["cache-control"] == "private, no-store"
        assert send(client, png(), headers=headers).status_code == 401
    elsewhere = {"Origin": "https://evil.example.com"}
    assert send(api, png(), headers=elsewhere).status_code == 403
    assert api.delete(url, headers=elsewhere).status_code == 403


def test_files_go_if_the_row_is_refused(app, api, dog, uploads):
    with app.state.engine.begin() as c:
        c.execute(
            text(
                "CREATE TRIGGER refuse BEFORE INSERT ON documents"
                " BEGIN SELECT RAISE(ABORT, 'refused'); END"
            )
        )
    with pytest.raises(Exception, match="refused"):
        send(api, png())
    assert list(uploads.iterdir()) == []


@both_kinds
def test_linking(api, upload, record, kind):
    document = upload()
    url = record(kind, document["id"])

    row = api.get(url).json()

    assert row["document_id"] == document["id"]
    assert row["document"] == document | {"uses": 1}
    assert api.get(f"/api/{kind}").json() == [row]


@both_kinds
def test_another_dogs_file_is_refused(api, upload, other_dog, record, kind, dog, shot):
    theirs = upload(dog_id=other_dog["id"])
    url = record(kind, None)
    body = {"document_id": theirs["id"]}
    new = body | (
        {"care_item_id": shot["id"], "given_on": "2027-03-02"}
        if kind == "care-events"
        else {"dog_id": dog["id"], "visited_on": "2027-03-02"}
    )
    for response in (change(api, url, **body), api.post(f"/api/{kind}", json=new)):
        assert response.status_code == 422
        (error,) = response.json()["detail"]
        assert error["loc"][-1] == "document_id"
        assert error["msg"] == "That file belongs to another dog"
    assert len(api.get(f"/api/{kind}").json()) == 1


@both_kinds
@pytest.mark.parametrize("with_another", [True, False])
def test_replacing_or_removing_deletes_the_old_file(
    api, upload, uploads, record, kind, with_another
):
    old, new = upload(), upload(png("blue"))
    url = record(kind, old["id"])

    assert change(api, url, notes="Same file").status_code == 200
    assert exists(api, uploads, old)

    answer = change(api, url, document_id=new["id"] if with_another else None)

    assert answer.status_code == 200
    assert (answer.json()["document"] or {}).get("id") == (new["id"] if with_another else None)
    assert not exists(api, uploads, old)
    assert exists(api, uploads, new)
    assert len(list(uploads.iterdir())) == 1


@both_kinds
def test_deleting_a_record_keeps_its_file_by_default(api, dog, upload, uploads, record, kind):
    document = upload()

    assert api.delete(record(kind, document["id"])).status_code == 204

    assert exists(api, uploads, document)
    kept = document | {"kept": True}
    assert api.get("/api/documents", params={"dog_id": dog["id"]}).json() == [kept]


@both_kinds
def test_deleting_a_record_with_its_file(api, upload, uploads, record, kind):
    document = upload()

    url = record(kind, document["id"])
    assert api.delete(url, params={"paperwork": "delete"}).status_code == 204

    assert not exists(api, uploads, document)
    assert list(uploads.iterdir()) == []


@both_kinds
def test_a_wrong_choice_deletes_nothing(api, upload, uploads, record, kind):
    document = upload()
    url = record(kind, document["id"])

    assert api.delete(url, params={"paperwork": "burn"}).status_code == 422

    assert api.get(url).json()["document_id"] == document["id"]
    assert exists(api, uploads, document)


def test_a_shared_file_stays_until_the_last_record_lets_go(api, upload, uploads, record):
    document = upload()
    first, second, third = (
        record(kind, document["id"]) for kind in ("care-events", "care-events", "visits")
    )
    assert api.get(first).json()["document"]["uses"] == 3

    change(api, first, document_id=None)
    assert exists(api, uploads, document)
    api.delete(second, params={"paperwork": "delete"})
    assert exists(api, uploads, document)
    # Something still uses it, so nobody has been asked whether to keep it.
    assert api.get(third).json()["document"] == document | {"uses": 1}

    api.delete(third, params={"paperwork": "delete"})
    assert not exists(api, uploads, document)


def test_a_kept_file_that_is_used_again_is_deleted_only_when_asked(api, upload, uploads, record):
    document = upload()
    api.delete(record("visits", document["id"]))

    url = record("care-events", document["id"])
    change(api, url, document_id=None)
    assert exists(api, uploads, document)

    url = record("care-events", document["id"])
    api.delete(url, params={"paperwork": "delete"})
    assert not exists(api, uploads, document)


def test_deleting_a_document(api, upload, uploads, record):
    document = upload()
    urls = [record("care-events", document["id"]), record("visits", document["id"])]

    assert api.delete(f"/api/documents/{document['id']}").status_code == 204

    assert not exists(api, uploads, document)
    for url in urls:
        row = api.get(url).json()
        assert (row["document_id"], row["document"]) == (None, None)


def test_list(api, dog, other_dog, upload, record):
    used, kept, _unused = upload(), upload(), upload()
    record("care-events", used["id"])
    api.delete(record("visits", kept["id"]))
    theirs = upload(dog_id=other_dog["id"])

    listed = api.get("/api/documents", params={"dog_id": dog["id"]}).json()

    assert [(each["id"], each["uses"], each["kept"]) for each in listed] == [
        (kept["id"], 0, True),
        (used["id"], 1, False),
    ]
    assert theirs["id"] not in {each["id"] for each in api.get("/api/documents").json()}


def age_folders(uploads, now) -> None:
    """The clock in tests isn't the computer's, so give folders the time they should have."""
    for path in uploads.iterdir():
        os.utime(path, (now.value.timestamp(),) * 2)


def test_leftovers_are_deleted_by_a_later_upload(api, upload, uploads, record, now):
    leftover, used, kept = upload(), upload(), upload()
    record("care-events", used["id"])
    api.delete(record("visits", kept["id"]))
    stray = uploads / "stray"
    stray.mkdir()
    age_folders(uploads, now)

    now.value += timedelta(days=2)
    upload()
    assert exists(api, uploads, leftover) and stray.exists()

    now.value += timedelta(minutes=1)
    newest = upload()

    assert not exists(api, uploads, leftover)
    assert not stray.exists()
    now.value += timedelta(days=1000)
    upload()
    assert exists(api, uploads, used) and exists(api, uploads, kept)
    assert not exists(api, uploads, newest)


def test_file_linked_while_another_uploads_is_kept(
    api, upload, uploads, record, now, monkeypatch
):
    old = upload()
    now.value += timedelta(days=3)

    def link_meanwhile(source, data_dir):
        record("care-events", old["id"])
        return store(source, data_dir)

    monkeypatch.setattr(api_documents, "store", link_meanwhile)
    upload()

    assert exists(api, uploads, old)


def test_a_folder_that_cannot_be_deleted_does_not_fail_the_request(
    api, upload, uploads, record, monkeypatch
):
    document = upload()
    url = record("visits", document["id"])

    def remove(*args):
        raise PermissionError("no")

    monkeypatch.setattr("pet_health.paperwork.remove", remove)

    assert api.delete(url, params={"paperwork": "delete"}).status_code == 204
    assert api.get(f"/api/documents/{document['id']}").status_code == 404


def test_deleting_a_dog_deletes_its_leftovers(api, dog, upload, uploads):
    upload()

    assert api.delete(f"/api/dogs/{dog['id']}").status_code == 204

    assert list(uploads.iterdir()) == []


def test_kept_paperwork_blocks_deleting_a_dog(api, dog, upload, uploads, record):
    kept, leftover = upload(), upload()
    api.delete(record("visits", kept["id"]))
    for item in api.get("/api/care-items").json():
        api.delete(f"/api/care-items/{item['id']}")

    response = api.delete(f"/api/dogs/{dog['id']}")

    assert response.status_code == 409
    assert response.json() == {"detail": "This dog still has paperwork. Delete that first."}
    # Nothing is deleted by a refusal.
    assert exists(api, uploads, kept) and exists(api, uploads, leftover)

    assert api.delete(f"/api/documents/{kept['id']}").status_code == 204
    assert api.delete(f"/api/dogs/{dog['id']}").status_code == 204


def test_dog_with_records_keeps_its_files(api, dog, upload, uploads, record):
    leftover = upload()
    record("visits", None)

    response = api.delete(f"/api/dogs/{dog['id']}")

    assert response.json() == {"detail": "This dog still has records. Delete those first."}
    assert exists(api, uploads, leftover)


class TestBatch:
    URL = "/api/care-events/batch"

    @pytest.fixture
    def rabies(self, api, dog) -> dict:
        new = {"dog_id": dog["id"], "kind": "shot", "name": "Rabies", "is_rabies": True}
        return api.post("/api/care-items", json=new).json()

    def test_saves_a_page_of_vaccines(self, api, upload, shot, rabies):
        document = upload()
        page = {"document_id": document["id"], "clinic": "North"}
        events = [
            page | {"care_item_id": shot["id"], "given_on": "2027-02-01"},
            page | {
                "care_item_id": shot["id"],
                "given_on": "2027-03-01",
                "next_due_as_printed": "2028-03-01",
            },
            page | {"care_item_id": rabies["id"], "given_on": "2027-03-01", "tag_number": "T1"},
        ]

        response = api.post(self.URL, json={"events": events})

        assert response.status_code == 201
        saved = response.json()
        for sent, got in zip(events, saved, strict=True):
            assert got | sent == got
            assert got["document"] == document | {"uses": 3}
            assert got["created_by"] == "a@example.com"
        items = {item["id"]: item for item in api.get("/api/care-items").json()}
        assert items[shot["id"]]["next_due"] == "2028-03-01"
        # No date was printed, so none is made up.
        assert items[rabies["id"]]["status"] == "date_needed"

    @pytest.mark.parametrize(
        ("field", "value"),
        [
            ("given_on", "2027-03-11"),
            ("next_due_as_printed", "2027-03-01"),
            ("care_item_id", 999),
            ("document_id", 999),
            ("clinic", "x" * 201),
        ],
    )
    def test_one_bad_event_saves_none(self, api, shot, rabies, field, value):
        good = {"care_item_id": shot["id"], "given_on": "2027-03-01"}
        bad = {"care_item_id": rabies["id"], "given_on": "2027-03-01"} | {field: value}

        response = api.post(self.URL, json={"events": [good, bad]})

        assert response.status_code == 422
        (error,) = response.json()["detail"]
        assert error["loc"] == ["body", "events", 1, field]
        assert api.get("/api/care-events").json() == []

    def test_same_vaccine_twice_on_one_day_is_refused(self, api, shot):
        event = {"care_item_id": shot["id"], "given_on": "2027-03-01"}

        response = api.post(self.URL, json={"events": [event, event]})

        assert response.status_code == 422
        (error,) = response.json()["detail"]
        assert error["loc"] == ["body", "events", 1, "given_on"]
        assert error["msg"] == "This vaccine is in the list twice for that day"
        assert api.get("/api/care-events").json() == []

    def test_a_dose_logged_meanwhile_saves_none(self, api, shot, rabies):
        old = {"care_item_id": shot["id"], "given_on": "2027-03-01"}
        seen = api.post("/api/care-events", json=old).json()["id"]
        events = [
            {"care_item_id": rabies["id"], "given_on": "2027-03-01", "seen_ids": []},
            old | {"seen_ids": []},
        ]

        response = api.post(self.URL, json={"events": events})

        assert response.status_code == 409
        assert response.json() == {"detail": "Something else is already logged for DHPP that day"}
        assert len(api.get("/api/care-events").json()) == 1

        events[1]["seen_ids"] = [seen]
        assert api.post(self.URL, json={"events": events}).status_code == 201

    @pytest.mark.parametrize("count", [0, 51])
    def test_size(self, api, shot, count):
        events = [
            {"care_item_id": shot["id"], "given_on": f"20{10 + n // 12}-{n % 12 + 1:02}-01"}
            for n in range(count)
        ]
        assert api.post(self.URL, json={"events": events}).status_code == 422
        assert api.get("/api/care-events").json() == []
