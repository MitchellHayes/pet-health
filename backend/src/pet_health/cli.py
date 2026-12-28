"""The `pet-health` command, the only supported way to start the app.

Going through `Settings` here is what keeps `AUTH_MODE=dev` on localhost.
"""

import argparse
import sys

import uvicorn
from pydantic import ValidationError

from pet_health.app import create_app
from pet_health.config import Settings
from pet_health.db import is_current, make_engine, migrate, prepare_data_dir


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="pet-health", description="Pet health tracker.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("serve", help="start the web server")
    commands.add_parser("migrate", help="create or update the database")
    command = parser.parse_args(argv).command

    try:
        settings = Settings()
    except ValidationError as error:
        _print_settings_errors(error)
        return 1
    except (OSError, UnicodeError) as error:
        return _fail(f"Could not read .env: {_first_line(error)}")

    run = _serve if command == "serve" else _migrate
    try:
        return run(settings)
    except Exception as error:
        return _fail(f"{command} failed: {_first_line(error)}")


def _serve(settings: Settings) -> int:
    prepare_data_dir(settings.data_dir)
    engine = make_engine(settings.data_dir)
    try:
        current = is_current(engine)
    finally:
        engine.dispose()
    if not current:
        return _fail("The database is not up to date. Run `pet-health migrate` first.")

    # The access log would write the calendar secret to the journal. Proxy headers
    # are off so that a request can't change the client address or scheme.
    uvicorn.run(
        create_app(settings),
        host=settings.host,
        port=settings.port,
        access_log=False,
        proxy_headers=False,
    )
    return 0


def _migrate(settings: Settings) -> int:
    prepare_data_dir(settings.data_dir)
    engine = make_engine(settings.data_dir)
    try:
        migrate(engine)
    finally:
        engine.dispose()
    return 0


def _print_settings_errors(error: ValidationError) -> None:
    """One line per problem, naming the variable and never its value."""
    for problem in error.errors(include_input=False, include_url=False):
        message = problem["msg"].removeprefix("Value error, ")
        name = ".".join(str(part) for part in problem["loc"]).upper()
        # Our own messages usually name the variable already.
        if name and name not in message:
            message = f"{name}: {message}"
        _fail(message)


def _first_line(error: Exception) -> str:
    """Database errors go on to quote the SQL, so keep only the first line."""
    return next(iter(str(error).splitlines()), type(error).__name__)


def _fail(message: str) -> int:
    print(message, file=sys.stderr)
    return 1
