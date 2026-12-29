"""What the endpoints share: field types, date limits and finding rows."""

import re
from collections.abc import Iterable
from datetime import date, timedelta
from pathlib import Path as FilePath
from typing import Annotated, get_type_hints
from zoneinfo import ZoneInfo

from fastapi import Depends, HTTPException, Path, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    create_model,
)
from sqlalchemy.orm import Session, sessionmaker

from pet_health.models import Base, Pet

EARLIEST_DAY = date(1990, 1, 1)
# How far ahead a due date may be: ten years, counting their leap days.
MAX_DAYS_AHEAD = 3653
# The largest number SQLite can hold; asking it about a larger one is an error.
MAX_ID = 2**63 - 1


class Input(BaseModel):
    """A request body. Unknown fields are refused, so a misspelt one isn't silently lost."""

    model_config = ConfigDict(extra="forbid")


def all_required[Body: Input](model: type[Body]) -> type[Body]:
    """The same fields with no defaults, for a body that replaces a whole record.

    With a default, a field that was left out would quietly wipe what was saved. Null
    is still taken wherever the field allows it, because that is a choice.
    """
    types = get_type_hints(model, include_extras=True)
    fields = {name: (types[name], ...) for name in model.model_fields}
    return create_model(f"{model.__name__}Required", __base__=model, **fields)


class Output(BaseModel):
    """A response body, which can be built straight from a database row."""

    model_config = ConfigDict(from_attributes=True)


def _written_as_a_day(value: object) -> object:
    """Pydantic alone would also take a number, or a date with a midnight time."""
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("Enter a date as YYYY-MM-DD")
    return value


def _storable(value: str) -> str:
    """JSON can spell half of a surrogate pair, which the database can't hold."""
    try:
        value.encode()
    except UnicodeEncodeError:
        raise ValueError("This text has a broken character in it. Please retype it.") from None
    return value


def _blank_to_none(value: str | None) -> str | None:
    return value or None


def _text(max_length: int, min_length: int = 0):
    """Trimmed text of a limited length."""
    limits = StringConstraints(
        strip_whitespace=True, min_length=min_length, max_length=max_length
    )
    return Annotated[str, limits, AfterValidator(_storable)]


def _optional_text(max_length: int):
    """Text that may be left out: trimmed, and null if nothing is left."""
    text = _text(max_length)
    return Annotated[text | None, AfterValidator(_blank_to_none)]


Day = Annotated[date, BeforeValidator(_written_as_a_day)]
Name = _text(100, min_length=1)
Breed = _text(100)
FileName = _text(255, min_length=1)
ShortText = _optional_text(200)
Notes = _optional_text(5000)
# An id sent in a body, one taken from the path, and one that a list can be filtered by.
Id = Annotated[int, Field(ge=1, le=MAX_ID)]
PathId = Annotated[int, Path(ge=1, le=MAX_ID)]
FilterId = Annotated[int | None, Query(ge=1, le=MAX_ID)]


def _sessions(request: Request) -> sessionmaker[Session]:
    return request.app.state.sessions


def _data_dir(request: Request) -> FilePath:
    return request.app.state.settings.data_dir


def _today(request: Request) -> date:
    """The date where the pets live, which near midnight is not the date in UTC."""
    time_zone = ZoneInfo(request.app.state.settings.tz)
    return request.app.state.now().astimezone(time_zone).date()


Sessions = Annotated[sessionmaker[Session], Depends(_sessions)]
DataDir = Annotated[FilePath, Depends(_data_dir)]
Today = Annotated[date, Depends(_today)]


def refuse_unknown_filters(request: Request) -> None:
    """Answers 422 if the address has a filter that the endpoint doesn't know.

    Left alone it would be ignored, and the answer would be every pet's records.
    """
    known = {param.alias for param in request.scope["route"].dependant.query_params}
    for name in request.query_params:
        if name not in known:
            raise RequestValidationError(
                [{"type": "extra_forbidden", "loc": ("query", name), "msg": "Unknown filter"}]
            )


def invalid(field: str, message: str) -> RequestValidationError:
    """An error for a field, answered the same way as FastAPI's own checks."""
    return RequestValidationError(
        [{"type": "value_error", "loc": ("body", field), "msg": message}]
    )


# Pydantic's error types in words for whoever filled in the form. `{...}` is filled from the
# error's `ctx`. The only shortest length in use is 1, so too short means blank.
MESSAGES = {
    "missing": "Fill this in",
    "string_too_short": "Fill this in",
    "string_too_long": "Use {max_length} characters or fewer",
    "date_parsing": "That date doesn't exist",
    "date_from_datetime_parsing": "That date doesn't exist",
    "float_type": "Enter a number",
    "float_parsing": "Enter a number",
    "int_parsing": "Enter a number",
    "int_from_float": "Enter a whole number",
    "finite_number": "Enter a number",
    "greater_than": "Must be more than {gt}",
    "less_than_equal": "Must be {le} or less",
    "literal_error": "Choose one of the options",
}


def _in_words(error: dict) -> str:
    """What to show under the field. A type not listed keeps the message it came with."""
    message = MESSAGES.get(error["type"])
    if message is None:
        # Pydantic puts this in front of what a validator of ours said.
        return error["msg"].removeprefix("Value error, ")
    # A limit on a float field is a float, but "300.0" reads oddly.
    limits = {name: str(value).removesuffix(".0") for name, value in error.get("ctx", {}).items()}
    return message.format(**limits)


async def answer_invalid(request: Request, error: RequestValidationError) -> JSONResponse:
    """FastAPI's 422, without the parts that may not survive being written as JSON.

    `input` repeats what was sent, which may be unencodable text or NaN, and `ctx` may
    hold an exception object. `msg` says what is wrong, in plain words.
    """
    detail = [
        {"type": each["type"], "loc": each["loc"], "msg": _in_words(each)}
        for each in error.errors()
    ]
    return JSONResponse({"detail": detail}, 422)


def check_past(field: str, value: date | None, today: date) -> None:
    """For the date something happened: it can't be in the future."""
    _check_range(field, value, today)


def check_due(field: str, value: date | None, today: date) -> None:
    """For the date something is due, which may be years ahead."""
    _check_range(field, value, today + timedelta(days=MAX_DAYS_AHEAD))


def _check_range(field: str, value: date | None, latest: date) -> None:
    if value is not None and not EARLIEST_DAY <= value <= latest:
        raise invalid(field, f"Enter a date from {EARLIEST_DAY} to {latest}")


def find[Row: Base](session: Session, model: type[Row], id: int, label: str) -> Row:
    """The row the path asks for. `label` names it in the message if it has gone."""
    row = session.get(model, id)
    if row is None:
        raise HTTPException(404, f"That {label} no longer exists")
    return row


def find_pet(session: Session, pet_id: int) -> Pet:
    """The pet a request body names. A missing one is a fault in that field, not a 404."""
    pet = session.get(Pet, pet_id)
    if pet is None:
        raise invalid("pet_id", "That pet no longer exists")
    return pet


def refuse_taken(name: str, names: Iterable[str]) -> None:
    """Answers 409 if the name is among those there already, in any mix of capitals.

    Call it inside `writing`, so that nobody can add the name between the check and the save.
    """
    if name.casefold() in {each.casefold() for each in names}:
        raise HTTPException(409, f"{name} has already been added")
