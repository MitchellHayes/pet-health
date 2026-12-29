"""The dogs, which every other record belongs to."""

from datetime import date
from typing import Literal

from fastapi import APIRouter
from sqlalchemy import select

from pet_health.api.common import (
    Day,
    Input,
    Name,
    Output,
    PathId,
    Sessions,
    Today,
    all_required,
    check_past,
    delete,
    find,
    refuse_taken,
)
from pet_health.db import reading, writing
from pet_health.models import Dog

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


class DogOut(Output):
    id: int
    name: str
    sex: Sex
    breed: str
    birth_date: date | None
    birth_date_is_estimate: bool
    # Returned only: it isn't in DogIn, so a request can't set it.
    photo_document_id: int | None


@router.get("")
def list_dogs(sessions: Sessions) -> list[DogOut]:
    with reading(sessions) as session:
        return [DogOut.model_validate(dog) for dog in session.scalars(select(Dog).order_by(Dog.id))]


@router.post("", status_code=201)
def add_dog(body: DogIn, sessions: Sessions, today: Today) -> DogOut:
    check_past("birth_date", body.birth_date, today)
    with writing(sessions) as session:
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


@router.delete("/{id}", status_code=204)
def remove_dog(id: PathId, sessions: Sessions) -> None:
    with writing(sessions) as session:
        dog = find(session, Dog, id, "dog")
        delete(session, dog, "This dog still has records. Delete those first.")
