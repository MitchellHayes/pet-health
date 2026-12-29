"""The `pet-health` command, the only supported way to start the app.

Going through `Settings` here is what keeps `AUTH_MODE=dev` on localhost.
"""

import argparse
import sys

import uvicorn
from pydantic import ValidationError

from pet_health.app import create_app
from pet_health.config import Settings
from pet_health.db import (
    DATABASE_NAME,
    is_current,
    is_from_newer_version,
    make_engine,
    migrate,
    prepare_data_dir,
)
from pet_health.frontend import PAGE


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
        name, message = type(error).__name__, _first_line(error)
        detail = name if message == name else f"{name}: {message}"
        return _fail(f"{command} failed: {detail}")


def _serve(settings: Settings) -> int:
    prepare_data_dir(settings.data_dir)
    engine = make_engine(settings.data_dir)
    try:
        current = is_current(engine)
        newer = not current and is_from_newer_version(engine)
    finally:
        engine.dispose()
    database = settings.data_dir / DATABASE_NAME
    if newer:
        return _fail(
            f"The database {database} was made by a newer version of the app. "
            "Update the app to use it."
        )
    if not current:
        return _fail(f"The database {database} is not up to date. Run `pet-health migrate` first.")
    if not (settings.frontend_dir / PAGE).is_file():
        print(
            f"Warning: no {PAGE} in {settings.frontend_dir}, so there are no web pages to serve.",
            file=sys.stderr,
        )

    # The access log would write the calendar secret to the journal. Proxy headers
    # are off so that a request can't change the client address or scheme.
    uvicorn.run(
        create_app(settings),
        host=settings.host,
        port=settings.port,
        access_log=False,
        proxy_headers=False,
        # The app has no WebSockets.
        ws="none",
        # The default of 5 seconds closes the connection between almost any two taps. A proxy or
        # tunnel may send the next request into one that is closing, and it is lost. This is
        # longer than proxies keep theirs, so they are the ones to close it.
        timeout_keep_alive=120,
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
