"""The pets, which every other record belongs to."""

from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException
from sqlalchemy import delete, select

from pet_health.api.common import (
    Breed,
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
from pet_health.models import CareEvent, CareItem, Document, Pet, Visit, Weight
from pet_health.paperwork import delete_document, writing_files

router = APIRouter(prefix="/api/pets")

Sex = Literal["female", "male"]
Species = Literal["dog", "cat"]
Color = Literal["orange", "tan", "gold", "blue", "mauve", "gray"]


class PetIn(Input):
    name: Name
    species: Species = "dog"
    color: Color = "gray"
    sex: Sex
    # Empty if it isn't known, or there is none.
    breed: Breed = ""
    birth_date: Day | None = None
    birth_date_is_estimate: bool = False


class PetChange(all_required(PetIn)):
    """What can be changed, which is all of it."""


class Archived(Input):
    archived: bool


class PetOut(Output):
    id: int
    name: str
    species: Species
    color: Color
    sex: Sex
    breed: str
    birth_date: date | None
    birth_date_is_estimate: bool
    # Returned only: it isn't in PetIn, so a request can't set it.
    photo_document_id: int | None
    archived: bool


@router.get("")
def list_pets(sessions: Sessions, archived: bool = False) -> list[PetOut]:
    """Those in use, or those in the archive."""
    query = select(Pet).where(Pet.archived == archived).order_by(Pet.id)
    with reading(sessions) as session:
        return [PetOut.model_validate(pet) for pet in session.scalars(query)]


@router.post("", status_code=201)
def add_pet(body: PetIn, sessions: Sessions, today: Today) -> PetOut:
    check_past("birth_date", body.birth_date, today)
    with writing(sessions) as session:
        for name in session.scalars(select(Pet.name).where(Pet.archived)):
            if name.casefold() == body.name.casefold():
                where = "is in the archive. Restore it in Settings, or use another name."
                raise HTTPException(409, f"{name} {where}")
        refuse_taken(body.name, session.scalars(select(Pet.name)))
        pet = Pet(**body.model_dump())
        session.add(pet)
        session.flush()
        return PetOut.model_validate(pet)


@router.get("/{id}")
def read_pet(id: PathId, sessions: Sessions) -> PetOut:
    with reading(sessions) as session:
        return PetOut.model_validate(find(session, Pet, id, "pet"))


@router.put("/{id}")
def change_pet(id: PathId, body: PetChange, sessions: Sessions, today: Today) -> PetOut:
    check_past("birth_date", body.birth_date, today)
    with writing(sessions) as session:
        pet = find(session, Pet, id, "pet")
        for field, value in body.model_dump().items():
            setattr(pet, field, value)
        session.flush()
        return PetOut.model_validate(pet)


@router.put("/{id}/archived")
def archive_pet(id: PathId, body: Archived, sessions: Sessions) -> PetOut:
    """Archives or restores it. Nothing else about it or its records changes."""
    with writing(sessions) as session:
        pet = find(session, Pet, id, "pet")
        pet.archived = body.archived
        session.flush()
        return PetOut.model_validate(pet)


@router.delete("/{id}", status_code=204)
def remove_pet(id: PathId, sessions: Sessions, data_dir: DataDir) -> None:
    """Deletes it with all its records and files, which only an archived pet can be."""
    with writing_files(sessions, data_dir) as session:
        pet = find(session, Pet, id, "pet")
        if not pet.archived:
            raise HTTPException(409, "Archive this pet before deleting it.")
        items = select(CareItem.id).where(CareItem.pet_id == id)
        session.execute(delete(CareEvent).where(CareEvent.care_item_id.in_(items)))
        for model in (CareItem, Visit, Weight):
            session.execute(delete(model).where(model.pet_id == id))
        for document in session.scalars(select(Document).where(Document.pet_id == id)).all():
            delete_document(session, document)
        session.delete(pet)
