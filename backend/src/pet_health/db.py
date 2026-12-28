"""The SQLite database: where it lives, how to connect and how to migrate it."""

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import URL, Connection, Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

DATABASE_NAME = "app.db"


def prepare_data_dir(data_dir: Path) -> None:
    """Creates the data folders. New ones are readable only by their owner."""
    for folder in (data_dir, data_dir / "uploads", data_dir / "backups"):
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)


def make_engine(data_dir: Path) -> Engine:
    """Makes the engine. Nothing is opened or created until it is first used."""
    engine = create_engine(URL.create("sqlite", database=str(data_dir / DATABASE_NAME)))
    event.listen(engine, "connect", _set_pragmas)
    return engine


def _set_pragmas(dbapi_connection, connection_record) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA busy_timeout=5000")
    cursor.close()


@contextmanager
def writing(sessions: sessionmaker[Session]) -> Iterator[Session]:
    """A transaction for changing data: committed at the end, rolled back on an error.

    It takes the write lock before reading anything, so a second writer waits for this
    one to finish instead of acting on data that is about to change.
    """
    with sessions.begin() as session:
        session.connection().exec_driver_sql("BEGIN IMMEDIATE")
        yield session


@contextmanager
def reading(sessions: sessionmaker[Session]) -> Iterator[Session]:
    """A transaction for answering a question. Nothing done in it is saved.

    Every query in it sees the same moment, however much is saved meanwhile, so an item
    can't be paired with events logged after it was read. It holds up no writers.
    """
    with sessions() as session:
        # sqlite3 begins nothing for a SELECT, so each would see its own moment.
        session.connection().exec_driver_sql("BEGIN")
        yield session


def _alembic_config() -> Config:
    config = Config()
    # "package:folder" finds the migrations wherever the package is installed.
    config.set_main_option("script_location", "pet_health:migrations")
    return config


def migrate(engine: Engine) -> None:
    """Brings the database up to the newest revision, all in one transaction.

    Foreign keys are off meanwhile, because changing a table can mean dropping and
    recreating it, and a drop with foreign keys on deletes or unlinks other rows.
    They are checked before committing.
    """
    config = _alembic_config()
    with engine.connect() as connection:
        # The settings below must not reach other users, so never pool this connection.
        connection.detach()
        sqlite = connection.connection.dbapi_connection
        # Stops pysqlite managing transactions; it wouldn't begin one before DDL.
        sqlite.isolation_level = None
        # Ignored inside a transaction, so it comes before BEGIN.
        sqlite.execute("PRAGMA foreign_keys=OFF")
        with connection.begin():
            connection.exec_driver_sql("BEGIN IMMEDIATE")
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
            _check_foreign_keys(connection)


def _check_foreign_keys(connection: Connection) -> None:
    broken = connection.exec_driver_sql("PRAGMA foreign_key_check").all()
    if broken:
        tables = ", ".join(sorted({row[0] for row in broken}))
        raise RuntimeError(f"The database has broken references in: {tables}. Nothing was changed.")


def is_current(engine: Engine) -> bool:
    heads = ScriptDirectory.from_config(_alembic_config()).get_heads()
    return set(_revisions_of(engine)) == set(heads)


def is_from_newer_version(engine: Engine) -> bool:
    """Whether the database is at a revision this code doesn't have."""
    scripts = ScriptDirectory.from_config(_alembic_config())
    known = {script.revision for script in scripts.walk_revisions()}
    return not known.issuperset(_revisions_of(engine))


def _revisions_of(engine: Engine) -> tuple[str, ...]:
    with engine.connect() as connection:
        return MigrationContext.configure(connection).get_current_heads()
