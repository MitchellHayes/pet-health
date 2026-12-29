"""The visits to a vet."""

from datetime import date

from fastapi import APIRouter
from sqlalchemy import select

from pet_health.api.common import (
    DataDir,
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
    find_pet,
)
from pet_health.api.documents import DocumentOut, Paperwork, check_document
from pet_health.db import reading, writing
from pet_health.models import Visit
from pet_health.paperwork import let_go, record_deleted, writing_files

router = APIRouter(prefix="/api/visits")


class VisitFields(Input):
    """What can be set at any time."""

    visited_on: Day
    clinic: ShortText = None
    reason: ShortText = None
    notes: Notes = None
    document_id: Id | None = None


class VisitChange(all_required(VisitFields)):
    """What can be changed."""


class VisitIn(VisitFields):
    """A new visit. Its pet is set once and can't be changed."""

    pet_id: Id


class VisitOut(Output):
    id: int
    pet_id: int
    visited_on: date
    clinic: str | None
    reason: str | None
    notes: str | None
    document_id: int | None
    document: DocumentOut | None


@router.get("")
def list_visits(
    sessions: Sessions,
    pet_id: FilterId = None,
) -> list[VisitOut]:
    """Newest first."""
    query = select(Visit).order_by(Visit.visited_on.desc(), Visit.id.desc())
    if pet_id is not None:
        query = query.where(Visit.pet_id == pet_id)
    with reading(sessions) as session:
        return [VisitOut.model_validate(visit) for visit in session.scalars(query)]


@router.post("", status_code=201)
def add_visit(body: VisitIn, sessions: Sessions, today: Today) -> VisitOut:
    check_past("visited_on", body.visited_on, today)
    with writing(sessions) as session:
        find_pet(session, body.pet_id)
        check_document(session, body.document_id, body.pet_id)
        visit = Visit(**body.model_dump())
        session.add(visit)
        session.flush()
        return VisitOut.model_validate(visit)


@router.get("/{id}")
def read_visit(id: PathId, sessions: Sessions) -> VisitOut:
    with reading(sessions) as session:
        return VisitOut.model_validate(find(session, Visit, id, "visit"))


@router.put("/{id}")
def change_visit(
    id: PathId, body: VisitChange, sessions: Sessions, today: Today, data_dir: DataDir
) -> VisitOut:
    check_past("visited_on", body.visited_on, today)
    with writing_files(sessions, data_dir) as session:
        visit = find(session, Visit, id, "visit")
        check_document(session, body.document_id, visit.pet_id)
        old = visit.document_id
        for field, value in body.model_dump().items():
            setattr(visit, field, value)
        session.flush()
        let_go(session, old)
        return VisitOut.model_validate(visit)


@router.delete("/{id}", status_code=204)
def remove_visit(
    id: PathId, sessions: Sessions, data_dir: DataDir, paperwork: Paperwork = "keep"
) -> None:
    with writing_files(sessions, data_dir) as session:
        visit = find(session, Visit, id, "visit")
        session.delete(visit)
        record_deleted(session, visit.document_id, keep=paperwork == "keep")
