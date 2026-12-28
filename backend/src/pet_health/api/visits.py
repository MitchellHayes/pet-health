"""The visits to a vet."""

from datetime import date

from fastapi import APIRouter
from sqlalchemy import select

from pet_health.api.common import (
    Day,
    FilterId,
    Id,
    Input,
    Notes,
    Output,
    PathId,
    Sessions,
    ShortText,
    Today,
    all_required,
    check_past,
    find,
    find_dog,
)
from pet_health.db import reading, writing
from pet_health.models import Visit

router = APIRouter(prefix="/api/visits")


class VisitFields(Input):
    """What can be set at any time."""

    visited_on: Day
    clinic: ShortText = None
    reason: ShortText = None
    notes: Notes = None


class VisitChange(all_required(VisitFields)):
    """What can be changed."""


class VisitIn(VisitFields):
    """A new visit. Its dog is set once and can't be changed."""

    dog_id: Id


class VisitOut(Output):
    id: int
    dog_id: int
    visited_on: date
    clinic: str | None
    reason: str | None
    notes: str | None
    # Returned only: it isn't in VisitIn, so a request can't set it.
    document_id: int | None


@router.get("")
def list_visits(
    sessions: Sessions,
    dog_id: FilterId = None,
) -> list[VisitOut]:
    """Newest first."""
    query = select(Visit).order_by(Visit.visited_on.desc(), Visit.id.desc())
    if dog_id is not None:
        query = query.where(Visit.dog_id == dog_id)
    with reading(sessions) as session:
        return [VisitOut.model_validate(visit) for visit in session.scalars(query)]


@router.post("", status_code=201)
def add_visit(body: VisitIn, sessions: Sessions, today: Today) -> VisitOut:
    check_past("visited_on", body.visited_on, today)
    with writing(sessions) as session:
        find_dog(session, body.dog_id)
        visit = Visit(**body.model_dump())
        session.add(visit)
        session.flush()
        return VisitOut.model_validate(visit)


@router.get("/{id}")
def read_visit(id: PathId, sessions: Sessions) -> VisitOut:
    with reading(sessions) as session:
        return VisitOut.model_validate(find(session, Visit, id, "visit"))


@router.put("/{id}")
def change_visit(id: PathId, body: VisitChange, sessions: Sessions, today: Today) -> VisitOut:
    check_past("visited_on", body.visited_on, today)
    with writing(sessions) as session:
        visit = find(session, Visit, id, "visit")
        for field, value in body.model_dump().items():
            setattr(visit, field, value)
        session.flush()
        return VisitOut.model_validate(visit)


@router.delete("/{id}", status_code=204)
def remove_visit(id: PathId, sessions: Sessions) -> None:
    with writing(sessions) as session:
        session.delete(find(session, Visit, id, "visit"))
