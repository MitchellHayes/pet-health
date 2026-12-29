"""The dogs, which every other record belongs to."""

from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException
from sqlalchemy import delete, select

from pet_health.api.common import (
    DataDir,
    Day,
    Input,
    Name,
    Output,
    PathId,
    Sessions,
    Today,
    all_required,
    check_past,
    find,
    refuse_taken,
)
from pet_health.db import reading, writing
from pet_health.models import CareEvent, CareItem, Document, Dog, Visit, Weight
from pet_health.paperwork import delete_document, writing_files

router = APIRouter(prefix="/api/dogs")

Sex = Literal["female", "male"]


class DogIn(Input):
    name: Name
    sex: Sex
    breed: Name
    birth_date: Day | None = None
    birth_date_is_estimate: bool = False


class DogChange(all_required(DogIn)):
    """What can be changed, which is all of it."""


class Archived(Input):
    archived: bool


class DogOut(Output):
    id: int
    name: str
    sex: Sex
    breed: str
    birth_date: date | None
    birth_date_is_estimate: bool
    # Returned only: it isn't in DogIn, so a request can't set it.
    photo_document_id: int | None
    archived: bool


@router.get("")
def list_dogs(sessions: Sessions, archived: bool = False) -> list[DogOut]:
    """Those in use, or those in the archive."""
    query = select(Dog).where(Dog.archived == archived).order_by(Dog.id)
    with reading(sessions) as session:
        return [DogOut.model_validate(dog) for dog in session.scalars(query)]


@router.post("", status_code=201)
def add_dog(body: DogIn, sessions: Sessions, today: Today) -> DogOut:
    check_past("birth_date", body.birth_date, today)
    with writing(sessions) as session:
        for name in session.scalars(select(Dog.name).where(Dog.archived)):
            if name.casefold() == body.name.casefold():
                where = "is in the archive. Restore it in Settings, or use another name."
                raise HTTPException(409, f"{name} {where}")
        refuse_taken(body.name, session.scalars(select(Dog.name)))
        dog = Dog(**body.model_dump())
        session.add(dog)
        session.flush()
        return DogOut.model_validate(dog)


@router.get("/{id}")
def read_dog(id: PathId, sessions: Sessions) -> DogOut:
    with reading(sessions) as session:
        return DogOut.model_validate(find(session, Dog, id, "dog"))


@router.put("/{id}")
def change_dog(id: PathId, body: DogChange, sessions: Sessions, today: Today) -> DogOut:
    check_past("birth_date", body.birth_date, today)
    with writing(sessions) as session:
        dog = find(session, Dog, id, "dog")
        for field, value in body.model_dump().items():
            setattr(dog, field, value)
        session.flush()
        return DogOut.model_validate(dog)


@router.put("/{id}/archived")
def archive_dog(id: PathId, body: Archived, sessions: Sessions) -> DogOut:
    """Archives or restores it. Nothing else about it or its records changes."""
    with writing(sessions) as session:
        dog = find(session, Dog, id, "dog")
        dog.archived = body.archived
        session.flush()
        return DogOut.model_validate(dog)


@router.delete("/{id}", status_code=204)
def remove_dog(id: PathId, sessions: Sessions, data_dir: DataDir) -> None:
    """Deletes it with all its records and files, which only an archived dog can be."""
    with writing_files(sessions, data_dir) as session:
        dog = find(session, Dog, id, "dog")
        if not dog.archived:
            raise HTTPException(409, "Archive this dog before deleting it.")
        items = select(CareItem.id).where(CareItem.dog_id == id)
        session.execute(delete(CareEvent).where(CareEvent.care_item_id.in_(items)))
        for model in (CareItem, Visit, Weight):
            session.execute(delete(model).where(model.dog_id == id))
        for document in session.scalars(select(Document).where(Document.dog_id == id)).all():
            delete_document(session, document)
        session.delete(dog)
