"""The SQLite database: where it lives, how to connect and how to migrate it."""

from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import URL, Engine, create_engine, event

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


def _alembic_config() -> Config:
    config = Config()
    # "package:folder" finds the migrations wherever the package is installed.
    config.set_main_option("script_location", "pet_health:migrations")
    return config


def migrate(engine: Engine) -> None:
    """Brings the database up to the newest revision."""
    config = _alembic_config()
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")


def is_current(engine: Engine) -> bool:
    heads = ScriptDirectory.from_config(_alembic_config()).get_heads()
    with engine.connect() as connection:
        current = MigrationContext.configure(connection).get_current_heads()
    return set(current) == set(heads)
