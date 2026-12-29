import shutil
import sqlite3
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import delete, func, insert, inspect, select, update
from sqlalchemy.exc import IntegrityError, StatementError
from sqlalchemy.orm import Session, sessionmaker

import pet_health
from pet_health import db
from pet_health.app import create_app
from pet_health.db import (
    DATABASE_NAME,
    is_current,
    make_engine,
    migrate,
    prepare_data_dir,
    reading,
    writing,
)
from pet_health.models import (
    Base,
    CalendarFeed,
    CareEvent,
    CareItem,
    Pet,
    Document,
    Visit,
    Weight,
)

CREATED_AT = datetime(2030, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
A_DAY = date(2030, 1, 2)

# One valid row for each table. Ids 1 of pets, care_items and documents are made by `session`.
ROWS = {
    Pet: {"name": "Testpet", "sex": "female", "breed": "Mutt"},
    CareItem: {"pet_id": 1, "kind": "med", "name": "Test med"},
    CareEvent: {
        "care_item_id": 1,
        "given_on": A_DAY,
        "created_by": "tester@example.com",
        "created_at": CREATED_AT,
    },
    Visit: {"pet_id": 1, "visited_on": A_DAY},
    Weight: {"pet_id": 1, "weighed_on": A_DAY, "weight_lb": 10.5},
    Document: {
        "pet_id": 1,
        "original_name": "paper.pdf",
        "stored_name": "stored-1",
        "mime_type": "application/pdf",
        "size": 100,
        "sha256": "0" * 64,
        "pages": 1,
        "images": 1,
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
    """A database holding one pet, one med and one document, each with id 1."""
    with Session(engine) as session:
        add(session, Pet)
        add(session, CareItem)
        add(session, Document, stored_name="existing")
        yield session


def test_pragmas(engine):
    with engine.connect() as c:
        assert c.exec_driver_sql("PRAGMA journal_mode").scalar() == "wal"
        assert c.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1
        assert c.exec_driver_sql("PRAGMA busy_timeout").scalar() == 5000


def test_writing_takes_the_lock_at_once(engine, tmp_path):
    other = sqlite3.connect(tmp_path / DATABASE_NAME, timeout=0.05, isolation_level=None)
    with closing(other):
        # Nothing is written inside the block: the lock must be held before any change.
        with writing(sessionmaker(engine)):
            with pytest.raises(sqlite3.OperationalError, match="locked"):
                other.execute("BEGIN IMMEDIATE")
        other.execute("BEGIN IMMEDIATE")
        other.execute("ROLLBACK")


def test_writing_saves_nothing_after_an_error(engine):
    sessions = sessionmaker(engine)

    with pytest.raises(RuntimeError, match="broke"):
        with writing(sessions) as session:
            session.add(Pet(**ROWS[Pet]))
            session.flush()
            raise RuntimeError("broke")

    with sessions() as session:
        assert session.scalars(select(Pet)).all() == []


def test_reading_sees_one_moment(engine):
    sessions = sessionmaker(engine)
    count = select(func.count(Pet.id))

    with reading(sessions) as session:
        assert session.scalar(count) == 0
        # Someone else can still save meanwhile: a reader doesn't hold up a writer.
        with writing(sessions) as other:
            other.add(Pet(**ROWS[Pet]))
        assert session.scalar(count) == 0

    with reading(sessions) as session:
        assert session.scalar(count) == 1


def test_reading_saves_nothing(engine):
    sessions = sessionmaker(engine)

    with reading(sessions) as session:
        session.add(Pet(**ROWS[Pet]))
        session.flush()

    with reading(sessions) as session:
        assert session.scalars(select(Pet)).all() == []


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
    pet = session.get(Pet, 1)
    item = session.get(CareItem, 1)

    assert pet.birth_date_is_estimate is False
    assert item.active is True
    assert item.is_rabies is False


REPEAT = {"repeat_every": 1, "repeat_unit": "month"}


@pytest.mark.parametrize(
    ("model", "valid", "broken", "message"),
    [
        pytest.param(Pet, {"sex": "male"}, {"sex": "other"}, "ck_dogs_sex", id="sex"),
        pytest.param(
            Pet, {"species": "cat"}, {"species": "bird"}, "ck_pets_species", id="species"
        ),
        pytest.param(Pet, {}, {"name": None}, "pets.name", id="pet-name"),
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
def test_deleting_pet_with_records_is_refused(session, record):
    pet_id = add(session, Pet)
    add(session, record, pet_id=pet_id)

    with pytest.raises(IntegrityError, match="FOREIGN KEY"):
        session.execute(delete(Pet).where(Pet.id == pet_id))


def test_deleting_care_item_with_events_is_refused(session):
    add(session, CareEvent)

    with pytest.raises(IntegrityError, match="FOREIGN KEY"):
        session.execute(delete(CareItem).where(CareItem.id == 1))


def test_deleting_document_clears_links(session):
    pet = session.get(Pet, 1)
    pet.photo_document_id = 1
    event_id = add(session, CareEvent, document_id=1)
    visit_id = add(session, Visit, document_id=1)

    session.execute(delete(Document).where(Document.id == 1))
    session.commit()

    assert pet.photo_document_id is None
    assert session.get(CareEvent, event_id).document_id is None
    assert session.get(Visit, visit_id).document_id is None


@pytest.fixture
def add_revision(tmp_path, monkeypatch):
    """Makes migrate() run a copy of the shipped migrations, to which tests can add revisions."""
    scripts = tmp_path / "migrations"
    shutil.copytree(
        Path(pet_health.__file__).parent / "migrations",
        scripts,
        ignore=shutil.ignore_patterns("__pycache__"),
    )
    config = Config()
    config.set_main_option("script_location", str(scripts))
    monkeypatch.setattr(db, "_alembic_config", lambda: config)

    def add_revision(revision: str, down_revision: str, *body: str) -> Path:
        path = scripts / "versions" / f"{revision}_test.py"
        lines = [
            "import sqlalchemy as sa",
            "from alembic import op",
            f"revision = {revision!r}",
            f"down_revision = {down_revision!r}",
            "def upgrade():",
            *(f"    {line}" for line in body),
        ]
        path.write_text("\n".join(lines) + "\n")
        return path

    return add_revision


def rebuild(table: str) -> tuple[str, str]:
    """Lines of a revision that makes SQLite drop and recreate a table."""
    return (
        f"with op.batch_alter_table({table!r}, recreate='always') as batch:",
        "    batch.add_column(sa.Column('added_by_test', sa.String()))",
    )


def revision_of(engine) -> str:
    with engine.connect() as c:
        return c.exec_driver_sql("SELECT version_num FROM alembic_version").scalar_one()


def assert_ordinary_connections(engine):
    with engine.connect() as first, engine.connect() as second:
        for c in (first, second):
            assert c.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1
            assert c.connection.dbapi_connection.isolation_level == ""


def test_page_counts_are_added_in_place(tmp_path):
    engine = make_engine(tmp_path)
    with engine.begin() as c:
        config = db._alembic_config()
        config.attributes["connection"] = c
        command.upgrade(config, "0001")
        c.exec_driver_sql("INSERT INTO dogs (name, sex, breed) VALUES ('Testpet', 'male', 'Mutt')")
        for name in ("stays", "goes"):
            c.exec_driver_sql(
                "INSERT INTO documents"
                " (dog_id, original_name, stored_name, mime_type, size, sha256, created_at)"
                " VALUES (1, 'paper.pdf', ?, 'application/pdf', 1, '0', '2030-01-02 03:04:05')",
                (name,),
            )
        c.exec_driver_sql("DELETE FROM documents WHERE stored_name = 'goes'")

    migrate(engine)

    with Session(engine) as session:
        document = session.scalars(select(Document)).one()
        assert (document.id, document.stored_name) == (1, "stays")
        assert (document.pages, document.images, document.kept) == (0, 0, False)
        # 2 was given out before, so it must not come back.
        assert add(session, Document) == 3
    engine.dispose()


def test_archived_is_added_in_place(tmp_path):
    engine = make_engine(tmp_path)
    with engine.begin() as c:
        config = db._alembic_config()
        config.attributes["connection"] = c
        command.upgrade(config, "0002")
        for name in ("Stays", "Goes"):
            c.exec_driver_sql(
                "INSERT INTO dogs (name, sex, breed) VALUES (?, 'male', 'Mutt')", (name,)
            )
        c.exec_driver_sql("DELETE FROM dogs WHERE name = 'Goes'")

    migrate(engine)

    with Session(engine) as session:
        pet = session.scalars(select(Pet)).one()
        assert (pet.id, pet.name, pet.archived) == (1, "Stays", False)
        # 2 was given out before, so it must not come back.
        assert add(session, Pet) == 3
    engine.dispose()


def test_dogs_become_pets_with_nothing_lost(tmp_path):
    """On a database with some of everything, also a dog that is archived and one that is gone."""
    engine = make_engine(tmp_path)
    records = ("care_items", "care_events", "visits", "weights", "documents", "calendar_feed")
    moment = "'2030-01-02 03:04:05'"

    def rows(c, table: str) -> list[tuple]:
        return [tuple(row) for row in c.exec_driver_sql(f"SELECT * FROM {table} ORDER BY id")]

    def counters(c) -> dict[str, int]:
        return dict(c.exec_driver_sql("SELECT name, seq FROM sqlite_sequence").all())

    with engine.begin() as c:
        config = db._alembic_config()
        config.attributes["connection"] = c
        command.upgrade(config, "0003")
        for name in ("Takumi", "Enzo", "Rex", "Goes"):
            c.exec_driver_sql(
                "INSERT INTO dogs (name, sex, breed, birth_date) VALUES (?, 'male', 'Mutt', ?)",
                (name, "2029-01-02"),
            )
        c.exec_driver_sql("DELETE FROM dogs WHERE name = 'Goes'")
        c.exec_driver_sql("UPDATE dogs SET archived = 1 WHERE name = 'Rex'")
        for dog in (1, 2, 3):
            for statement in (
                "INSERT INTO documents (dog_id, original_name, stored_name, mime_type, size,"
                f" sha256, created_at) VALUES ({dog}, 'a.pdf', 'file-{dog}', 'x', 1, '0', {moment})",
                f"INSERT INTO care_items (dog_id, kind, name) VALUES ({dog}, 'shot', 'Rabies')",
                "INSERT INTO care_events (care_item_id, given_on, document_id, created_by,"
                f" created_at) VALUES ({dog}, '2030-01-02', {dog}, 'sam', {moment})",
                f"INSERT INTO visits (dog_id, visited_on) VALUES ({dog}, '2030-01-02')",
                f"INSERT INTO weights (dog_id, weighed_on, weight_lb) VALUES ({dog}, '2030-01-02', 9)",
            ):
                c.exec_driver_sql(statement)
        c.exec_driver_sql("UPDATE dogs SET photo_document_id = 1 WHERE id = 1")
        c.exec_driver_sql("DELETE FROM weights WHERE id = 3")
        c.exec_driver_sql(f"INSERT INTO calendar_feed VALUES (1, 'secret', {moment})")
        before = {table: rows(c, table) for table in records}
        dogs, counted = rows(c, "dogs"), counters(c)

    migrate(engine)
    migrate(engine)

    with engine.connect() as c:
        assert {table: rows(c, table) for table in records} == before
        colors = [("dog", "orange"), ("dog", "tan"), ("dog", "gray")]
        assert rows(c, "pets") == [dog + added for dog, added in zip(dogs, colors, strict=True)]
        assert counters(c) == {("pets" if k == "dogs" else k): v for k, v in counted.items()}
        assert "dogs" not in inspect(c).get_table_names()
    with Session(engine) as session:
        # 4 was given out before, so it must not come back.
        assert add(session, Pet) == 5
        with pytest.raises(IntegrityError, match="FOREIGN KEY"):
            session.execute(delete(Pet).where(Pet.id == 1))
    engine.dispose()


def test_rebuilding_documents_keeps_links(engine, session, add_revision):
    session.execute(update(Pet).values(photo_document_id=1))
    event_id = add(session, CareEvent, document_id=1)
    visit_id = add(session, Visit, document_id=1)
    session.close()
    add_revision("0005", "0004", *rebuild("documents"))

    migrate(engine)

    assert revision_of(engine) == "0005"
    assert session.get(Pet, 1).photo_document_id == 1
    assert session.get(CareEvent, event_id).document_id == 1
    assert session.get(Visit, visit_id).document_id == 1
    assert_ordinary_connections(engine)


def test_rebuilding_pets_with_records_works(engine, session, add_revision):
    weight_id = add(session, Weight)
    session.close()
    add_revision("0005", "0004", *rebuild("pets"))

    migrate(engine)

    assert revision_of(engine) == "0005"
    assert session.get(Weight, weight_id).pet_id == 1
    assert session.get(CareItem, 1).pet_id == 1


def test_failed_upgrade_changes_nothing(engine, add_revision):
    add_revision("0005", "0004", "op.create_table('first', sa.Column('id', sa.Integer()))")
    failing = add_revision(
        "0006",
        "0005",
        "op.create_table('second', sa.Column('id', sa.Integer()))",
        "raise RuntimeError('migration broke')",
    )

    with pytest.raises(RuntimeError, match="migration broke"):
        migrate(engine)

    assert {"first", "second"}.isdisjoint(inspect(engine).get_table_names())
    assert revision_of(engine) == "0004"
    assert_ordinary_connections(engine)

    failing.unlink()
    migrate(engine)

    assert "first" in inspect(engine).get_table_names()
    assert revision_of(engine) == "0005"


def test_dangling_reference_is_rolled_back(engine, add_revision):
    add_revision(
        "0005",
        "0004",
        "op.create_table('first', sa.Column('id', sa.Integer()))",
        'op.execute("INSERT INTO weights (pet_id, weighed_on, weight_lb) '
        "VALUES (999, '2030-01-02', 1)\")",
    )

    message = r"^The database has broken references in: weights\. Nothing was changed\.$"
    with pytest.raises(RuntimeError, match=message):
        migrate(engine)

    assert "first" not in inspect(engine).get_table_names()
    with engine.connect() as c:
        assert c.exec_driver_sql("SELECT count(*) FROM weights").scalar() == 0
    assert revision_of(engine) == "0004"
    assert_ordinary_connections(engine)


@pytest.mark.parametrize("model", [Pet, CareItem, CareEvent, Visit, Weight, Document])
def test_record_ids_are_never_reused(session, model):
    first = add(session, model)
    session.execute(delete(model).where(model.id == first))
    session.commit()

    assert add(session, model) > first
