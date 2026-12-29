"""The care items: the shots and meds each dog needs on a schedule."""

from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from pet_health.api.common import (
    DataDir,
    Day,
    FilterId,
    Id,
    Input,
    Name,
    Output,
    PathId,
    Sessions,
    Today,
    all_required,
    check_due,
    check_past,
    find,
    find_dog,
    invalid,
    refuse_taken,
)
from pet_health.api.documents import DocumentOut, Paperwork
from pet_health.care import latest_events, recalculate
from pet_health.db import reading, writing
from pet_health.models import CareEvent, CareItem, Dog
from pet_health.paperwork import record_deleted, writing_files
from pet_health.rules import Status, status_of, suggest_next_due

router = APIRouter(prefix="/api/care-items")

Kind = Literal["shot", "med"]
Unit = Literal["day", "week", "month", "year"]

# The longest a med may go between doses, which is ten years in each unit.
LONGEST_REPEAT: dict[Unit, int] = {"day": 3650, "week": 520, "month": 120, "year": 10}


class ItemFields(Input):
    """What can be set at any time. `next_due` isn't here: it is worked out, never sent."""

    name: Name
    initial_next_due: Day | None = None
    repeat_every: int | None = None
    repeat_unit: Unit | None = None
    is_rabies: bool = False
    active: bool = True


class ItemChange(all_required(ItemFields)):
    """What can be changed."""


class ItemIn(ItemFields):
    """A new item. Its dog and kind are set once and can't be changed."""

    dog_id: Id
    kind: Kind
    # When it was given before it was added here, if it was. Saved as its first event.
    last_given_on: Day | None = None


class EventOut(Output):
    id: int
    care_item_id: int
    given_on: date
    next_due_as_printed: date | None
    product: str | None
    lot_number: str | None
    tag_number: str | None
    duration_label: str | None
    clinic: str | None
    notes: str | None
    document_id: int | None
    document: DocumentOut | None
    created_by: str
    created_at: datetime


class ItemOut(Output):
    id: int
    dog_id: int
    kind: Kind
    name: str
    initial_next_due: date | None
    next_due: date | None
    repeat_every: int | None
    repeat_unit: Unit | None
    is_rabies: bool
    active: bool
    status: Status
    latest_events: list[EventOut]


class SuggestionOut(Output):
    next_due: date | None


def _check(body: ItemFields, kind: str, today: date) -> None:
    """The checks that depend on more than one field, or on today."""
    check_due("initial_next_due", body.initial_next_due, today)
    every, unit = body.repeat_every, body.repeat_unit
    if kind != "med" and (every is not None or unit is not None):
        raise invalid("repeat_every", "Only meds can repeat")
    if (every is None) != (unit is None):
        missing = "repeat_every" if every is None else "repeat_unit"
        raise invalid(missing, "Set both repeat fields, or neither")
    if every is not None and not 1 <= every <= LONGEST_REPEAT[unit]:
        raise invalid("repeat_every", f"Must be between 1 and {LONGEST_REPEAT[unit]}")
    if kind != "shot" and body.is_rabies:
        raise invalid("is_rabies", "Only a vaccine can be a rabies vaccine")


def _out(session: Session, item: CareItem, today: date) -> ItemOut:
    """The item as answered. Its status is worked out now, since it changes with the date."""
    events = latest_events(session, item.id)
    columns = {column.name: getattr(item, column.name) for column in CareItem.__table__.columns}
    status = status_of(item.next_due, ever_given=bool(events), today=today)
    return ItemOut.model_validate(columns | {"status": status, "latest_events": events})


@router.get("")
def list_items(
    sessions: Sessions,
    today: Today,
    dog_id: FilterId = None,
) -> list[ItemOut]:
    """Of one dog, or of every dog that isn't archived."""
    query = select(CareItem).order_by(CareItem.id)
    if dog_id is not None:
        query = query.where(CareItem.dog_id == dog_id)
    else:
        query = query.join(Dog).where(~Dog.archived)
    with reading(sessions) as session:
        return [_out(session, item, today) for item in session.scalars(query)]


@router.post("", status_code=201)
def add_item(body: ItemIn, request: Request, sessions: Sessions, today: Today) -> ItemOut:
    _check(body, body.kind, today)
    given, due = body.last_given_on, body.initial_next_due
    check_past("last_given_on", given, today)
    if given is not None and due is not None and due <= given:
        raise invalid("initial_next_due", "Must be after the date it was last given")
    with writing(sessions) as session:
        find_dog(session, body.dog_id)
        # A shot and a med may share a name. One that is no longer tracked still has its own.
        of_kind = select(CareItem.name).where(
            CareItem.dog_id == body.dog_id, CareItem.kind == body.kind
        )
        refuse_taken(body.name, session.scalars(of_kind))
        item = CareItem(**body.model_dump(exclude={"last_given_on"}))
        session.add(item)
        session.flush()
        if given is not None:
            event = CareEvent(
                care_item_id=item.id,
                given_on=given,
                # Null if none was entered: it is never worked out, not even for a repeat.
                next_due_as_printed=due,
                created_by=request.state.user_email,
                created_at=request.app.state.now(),
            )
            session.add(event)
            session.flush()
        recalculate(session, item)
        session.flush()
        return _out(session, item, today)


@router.get("/{id}")
def read_item(id: PathId, sessions: Sessions, today: Today) -> ItemOut:
    with reading(sessions) as session:
        return _out(session, find(session, CareItem, id, "care item"), today)


@router.put("/{id}")
def change_item(id: PathId, body: ItemChange, sessions: Sessions, today: Today) -> ItemOut:
    with writing(sessions) as session:
        item = find(session, CareItem, id, "care item")
        # Here rather than before the transaction, because the rules depend on the kind.
        _check(body, item.kind, today)
        for field, value in body.model_dump().items():
            setattr(item, field, value)
        recalculate(session, item)
        session.flush()
        return _out(session, item, today)


@router.delete("/{id}", status_code=204)
def remove_item(
    id: PathId, sessions: Sessions, data_dir: DataDir, paperwork: Paperwork = "keep"
) -> None:
    """Deletes it with its records. One that has any must no longer be tracked."""
    with writing_files(sessions, data_dir) as session:
        item = find(session, CareItem, id, "care item")
        events = session.scalars(select(CareEvent).where(CareEvent.care_item_id == id)).all()
        if events and item.active:
            raise HTTPException(409, "This item has been logged. Stop tracking it first.")
        # A file goes only if no other record has it, so all of these go first.
        files = {event.document_id for event in events}
        for event in events:
            session.delete(event)
        for document_id in files:
            record_deleted(session, document_id, keep=paperwork == "keep")
        session.delete(item)


@router.get("/{id}/suggested-next-due")
def suggest(id: PathId, given_on: Day, sessions: Sessions, today: Today) -> SuggestionOut:
    """A date to offer when logging a dose. Only a repeating med gets one."""
    check_past("given_on", given_on, today)
    with reading(sessions) as session:
        item = find(session, CareItem, id, "care item")
        # A shot's next date is whatever the vet printed, so it is never calculated.
        if item.kind != "med" or item.repeat_every is None:
            return SuggestionOut(next_due=None)
        return SuggestionOut(
            next_due=suggest_next_due(given_on, item.repeat_every, item.repeat_unit)
        )
