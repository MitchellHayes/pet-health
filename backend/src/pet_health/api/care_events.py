"""The care events: each time a shot or med was given."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from typing import Annotated

from fastapi import APIRouter, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from pet_health.api.care_items import EventOut
from pet_health.api.common import (
    DataDir,
    Day,
    FilterId,
    Id,
    Input,
    Notes,
    PathId,
    Sessions,
    ShortText,
    Today,
    all_required,
    check_due,
    check_past,
    find,
    invalid,
)
from pet_health.api.documents import Paperwork, check_document
from pet_health.care import recalculate
from pet_health.db import reading, writing
from pet_health.models import CareEvent, CareItem
from pet_health.paperwork import let_go, record_deleted, writing_files

router = APIRouter(prefix="/api/care-events")


class EventFields(Input):
    """What can be set at any time."""

    given_on: Day
    # For a shot, the date printed on its paperwork. For a med, the next date the user
    # confirmed. The server never fills it in.
    next_due_as_printed: Day | None = None
    product: ShortText = None
    lot_number: ShortText = None
    tag_number: ShortText = None
    duration_label: ShortText = None
    clinic: ShortText = None
    notes: Notes = None
    # A document may be shared, as when one page lists several vaccines.
    document_id: Id | None = None


class EventChange(all_required(EventFields)):
    """What can be changed. Who logged an event, and when, stay as they were."""


class EventIn(EventFields):
    """A new event. Its item is set once and can't be changed."""

    care_item_id: Id
    # The events the user has been shown for this item and day. If there are others, nothing
    # is saved, so two phones can't log one dose twice. Left out, nothing is checked.
    seen_ids: list[Id] | None = None


class EventsIn(Input):
    """Several new events, such as every vaccine on one page."""

    events: Annotated[list[EventIn], Field(min_length=1, max_length=50)]


def _check(body: EventFields, today: date) -> None:
    """The checks that depend on more than one field, or on today."""
    check_past("given_on", body.given_on, today)
    check_due("next_due_as_printed", body.next_due_as_printed, today)
    due = body.next_due_as_printed
    if due is not None and due <= body.given_on:
        raise invalid("next_due_as_printed", "Must be after the date it was given")


def _refuse_unseen(session: Session, body: EventIn, what: str = "") -> None:
    """Answers 409 if the day has an event that the user hasn't been shown."""
    if body.seen_ids is None:
        return
    of_day = select(CareEvent.id).where(
        CareEvent.care_item_id == body.care_item_id, CareEvent.given_on == body.given_on
    )
    if not set(session.scalars(of_day)).issubset(body.seen_ids):
        raise HTTPException(409, f"Something else is already logged for {what}that day")


def _find_item(session: Session, body: EventIn) -> CareItem:
    """The item to log, once its document is known to be for the same pet."""
    item = session.get(CareItem, body.care_item_id)
    if item is None:
        raise invalid("care_item_id", "That care item no longer exists")
    check_document(session, body.document_id, item.pet_id)
    return item


def _add(session: Session, body: EventIn, request: Request) -> CareEvent:
    event = CareEvent(
        **body.model_dump(exclude={"seen_ids"}),
        created_by=request.state.user_email,
        created_at=request.app.state.now(),
    )
    session.add(event)
    _recalculate_item(session, event.care_item_id)
    return event


@contextmanager
def _in_event(index: int) -> Iterator[None]:
    """Makes a field error say which event of a batch it is about."""
    try:
        yield
    except RequestValidationError as error:
        raise RequestValidationError(
            [
                {**each, "loc": ("body", "events", index, *each["loc"][1:])}
                for each in error.errors()
            ]
        ) from None


def _recalculate_item(session: Session, item_id: int) -> None:
    """Brings the item's due date in line with its events, including unsaved changes."""
    session.flush()
    recalculate(session, session.get_one(CareItem, item_id))


@router.get("")
def list_events(
    sessions: Sessions,
    pet_id: FilterId = None,
    care_item_id: FilterId = None,
) -> list[EventOut]:
    """Newest first."""
    query = select(CareEvent).order_by(CareEvent.given_on.desc(), CareEvent.id.desc())
    if pet_id is not None:
        query = query.join(CareItem).where(CareItem.pet_id == pet_id)
    if care_item_id is not None:
        query = query.where(CareEvent.care_item_id == care_item_id)
    with reading(sessions) as session:
        return [EventOut.model_validate(event) for event in session.scalars(query)]


@router.post("", status_code=201)
def add_event(body: EventIn, request: Request, sessions: Sessions, today: Today) -> EventOut:
    _check(body, today)
    with writing(sessions) as session:
        _find_item(session, body)
        _refuse_unseen(session, body)
        return EventOut.model_validate(_add(session, body, request))


@router.post("/batch", status_code=201)
def add_events(
    body: EventsIn, request: Request, sessions: Sessions, today: Today
) -> list[EventOut]:
    """Saves all of them, or none if there is anything wrong with one."""
    listed = set()
    with writing(sessions) as session:
        # Everything is checked before anything is added, so these can't count each other.
        for index, event in enumerate(body.events):
            with _in_event(index):
                _check(event, today)
                item = _find_item(session, event)
                if (item.id, event.given_on) in listed:
                    raise invalid("given_on", "This vaccine is in the list twice for that day")
            listed.add((item.id, event.given_on))
            _refuse_unseen(session, event, f"{item.name} ")
        added = [_add(session, event, request) for event in body.events]
        return [EventOut.model_validate(event) for event in added]


@router.get("/{id}")
def read_event(id: PathId, sessions: Sessions) -> EventOut:
    with reading(sessions) as session:
        return EventOut.model_validate(find(session, CareEvent, id, "record"))


@router.put("/{id}")
def change_event(
    id: PathId, body: EventChange, sessions: Sessions, today: Today, data_dir: DataDir
) -> EventOut:
    _check(body, today)
    with writing_files(sessions, data_dir) as session:
        event = find(session, CareEvent, id, "record")
        pet_id = session.get_one(CareItem, event.care_item_id).pet_id
        check_document(session, body.document_id, pet_id)
        old = event.document_id
        for field, value in body.model_dump().items():
            setattr(event, field, value)
        _recalculate_item(session, event.care_item_id)
        let_go(session, old)
        return EventOut.model_validate(event)


@router.delete("/{id}", status_code=204)
def remove_event(
    id: PathId, sessions: Sessions, data_dir: DataDir, paperwork: Paperwork = "keep"
) -> None:
    with writing_files(sessions, data_dir) as session:
        event = find(session, CareEvent, id, "record")
        session.delete(event)
        _recalculate_item(session, event.care_item_id)
        record_deleted(session, event.document_id, keep=paperwork == "keep")
