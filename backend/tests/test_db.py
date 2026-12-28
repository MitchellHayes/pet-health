from datetime import date, datetime, timedelta, timezone

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import delete, insert, select
from sqlalchemy.exc import IntegrityError, StatementError
from sqlalchemy.orm import Session

from pet_health.app import create_app
from pet_health.db import is_current, make_engine, migrate, prepare_data_dir
from pet_health.models import (
    Base,
    CalendarFeed,
    CareEvent,
    CareItem,
    Dog,
    Document,
    Visit,
    Weight,
)

CREATED_AT = datetime(2030, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
A_DAY = date(2030, 1, 2)

# One valid row for each table. Ids 1 of dogs, care_items and documents are made by `session`.
ROWS = {
    Dog: {"name": "Testdog", "sex": "female", "breed": "Mutt"},
    CareItem: {"dog_id": 1, "kind": "med", "name": "Test med"},
    CareEvent: {
        "care_item_id": 1,
        "given_on": A_DAY,
        "created_by": "tester@example.com",
        "created_at": CREATED_AT,
    },
    Visit: {"dog_id": 1, "visited_on": A_DAY},
    Weight: {"dog_id": 1, "weighed_on": A_DAY, "weight_lb": 10.5},
    Document: {
        "dog_id": 1,
        "original_name": "paper.pdf",
        "stored_name": "stored-1",
        "mime_type": "application/pdf",
        "size": 100,
        "sha256": "0" * 64,
        "created_at": CREATED_AT,
    },
    CalendarFeed: {"id": 1, "secret": "test-secret", "created_at": CREATED_AT},
}


def add(session, model, **changes) -> int:
    row_id = session.execute(insert(model).values(ROWS[model] | changes)).inserted_primary_key[0]
    session.commit()
    return row_id


@pytest.fixture
def session(engine):
    """A database holding one dog, one med and one document, each with id 1."""
    with Session(engine) as session:
        add(session, Dog)
        add(session, CareItem)
        add(session, Document, stored_name="existing")
        yield session


def test_pragmas(engine):
    with engine.connect() as c:
        assert c.exec_driver_sql("PRAGMA journal_mode").scalar() == "wal"
        assert c.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1
        assert c.exec_driver_sql("PRAGMA busy_timeout").scalar() == 5000


def test_migration_matches_models(engine):
    with engine.connect() as c:
        ctx = MigrationContext.configure(c)
        assert compare_metadata(ctx, Base.metadata) == []


def test_is_current(tmp_path):
    engine = make_engine(tmp_path)
    assert is_current(engine) is False
    migrate(engine)
    assert is_current(engine) is True
    migrate(engine)  # running twice is harmless
    engine.dispose()


def test_data_dir_layout(tmp_path):
    data_dir = tmp_path / "data"

    prepare_data_dir(data_dir)
    prepare_data_dir(data_dir)  # running twice is harmless

    for folder in (data_dir, data_dir / "uploads", data_dir / "backups"):
        assert folder.is_dir()
        assert folder.stat().st_mode & 0o777 == 0o700


def test_create_app_touches_no_files(settings):
    app = create_app(settings)

    assert not settings.data_dir.exists()
    assert app.state.engine.url.database == str(settings.data_dir / "app.db")
    with app.state.sessions() as session:
        assert session.bind is app.state.engine


def test_dates_are_stored_as_iso_text(session):
    add(session, Weight, weighed_on=date(2028, 2, 29))

    stored = session.connection().exec_driver_sql("SELECT weighed_on FROM weights").scalar()

    assert stored == "2028-02-29"


def test_created_at_round_trips_as_aware_utc(session):
    five_hours_behind = timezone(timedelta(hours=-5))
    add(session, CareEvent, created_at=datetime(2030, 1, 1, 22, 4, 5, tzinfo=five_hours_behind))

    created_at = session.scalars(select(CareEvent.created_at)).one()

    assert created_at == CREATED_AT
    assert created_at.utcoffset() == timedelta(0)


def test_naive_datetime_is_refused(session):
    with pytest.raises(StatementError, match="time zone"):
        add(session, CareEvent, created_at=datetime(2030, 1, 2, 3, 4, 5))


def test_defaults(session):
    dog = session.get(Dog, 1)
    item = session.get(CareItem, 1)

    assert dog.birth_date_is_estimate is False
    assert item.active is True
    assert item.is_rabies is False


REPEAT = {"repeat_every": 1, "repeat_unit": "month"}


@pytest.mark.parametrize(
    ("model", "valid", "broken", "message"),
    [
        pytest.param(Dog, {"sex": "male"}, {"sex": "other"}, "ck_dogs_sex", id="sex"),
        pytest.param(Dog, {}, {"name": None}, "dogs.name", id="dog-name"),
        pytest.param(CareItem, {"kind": "shot"}, {"kind": "food"}, "ck_care_items_kind", id="kind"),
        pytest.param(
            CareItem, REPEAT, {"repeat_unit": "hour"}, "ck_care_items_repeat_unit", id="unit"
        ),
        pytest.param(
            CareItem, REPEAT, {"repeat_unit": None}, "ck_care_items_repeat_pair", id="no-unit"
        ),
        pytest.param(
            CareItem, REPEAT, {"repeat_every": None}, "ck_care_items_repeat_pair", id="no-every"
        ),
        pytest.param(
            CareItem, REPEAT, {"kind": "shot"}, "ck_care_items_repeat_meds_only", id="shot-repeat"
        ),
        pytest.param(
            CareItem,
            REPEAT,
            {"repeat_every": 0},
            "ck_care_items_repeat_every_positive",
            id="zero-repeat",
        ),
        pytest.param(
            CareItem,
            {"kind": "shot", "is_rabies": True},
            {"kind": "med"},
            "ck_care_items_rabies_shots_only",
            id="rabies-med",
        ),
        pytest.param(CareEvent, {}, {"created_by": None}, "care_events.created_by", id="by"),
        pytest.param(CareEvent, {}, {"created_at": None}, "care_events.created_at", id="at"),
        pytest.param(
            Weight, {}, {"weight_lb": 0}, "ck_weights_weight_lb_positive", id="zero-weight"
        ),
        pytest.param(Document, {}, {}, "documents.stored_name", id="stored-name-twice"),
        pytest.param(CalendarFeed, {}, {"id": 2}, "ck_calendar_feed_single_row", id="second-feed"),
    ],
)
def test_schema_rejects(session, model, valid, broken, message):
    add(session, model, **valid)

    with pytest.raises(IntegrityError, match=message):
        add(session, model, **valid | broken)


def test_item_can_be_due_before_any_event(session):
    item_id = add(session, CareItem, kind="shot", initial_next_due=A_DAY, next_due=A_DAY)

    item = session.get(CareItem, item_id)

    assert (item.initial_next_due, item.next_due) == (A_DAY, A_DAY)


@pytest.mark.parametrize("record", [CareItem, Visit, Weight, Document])
def test_deleting_dog_with_records_is_refused(session, record):
    dog_id = add(session, Dog)
    add(session, record, dog_id=dog_id)

    with pytest.raises(IntegrityError, match="FOREIGN KEY"):
        session.execute(delete(Dog).where(Dog.id == dog_id))


def test_deleting_care_item_with_events_is_refused(session):
    add(session, CareEvent)

    with pytest.raises(IntegrityError, match="FOREIGN KEY"):
        session.execute(delete(CareItem).where(CareItem.id == 1))


def test_deleting_document_clears_links(session):
    dog = session.get(Dog, 1)
    dog.photo_document_id = 1
    event_id = add(session, CareEvent, document_id=1)
    visit_id = add(session, Visit, document_id=1)

    session.execute(delete(Document).where(Document.id == 1))
    session.commit()

    assert dog.photo_document_id is None
    assert session.get(CareEvent, event_id).document_id is None
    assert session.get(Visit, visit_id).document_id is None
