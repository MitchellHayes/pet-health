"""What each dog weighed, and when."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import select

from pet_health.api.common import (
    MAX_ID,
    Day,
    Id,
    Input,
    Output,
    PathId,
    Sessions,
    Today,
    check_past,
    find,
    find_dog,
)
from pet_health.db import reading, writing
from pet_health.models import Weight

router = APIRouter(prefix="/api/weights")

# The parser takes NaN and Infinity. The limits shut them out too, but that is easy to lose.
Pounds = Annotated[float, Field(gt=0, le=300, allow_inf_nan=False)]


class WeightChange(Input):
    """What can be changed."""

    weighed_on: Day
    weight_lb: Pounds


class WeightIn(WeightChange):
    """A new weight. Its dog is set once and can't be changed."""

    dog_id: Id


class WeightOut(Output):
    id: int
    dog_id: int
    weighed_on: date
    weight_lb: float


@router.get("")
def list_weights(
    sessions: Sessions,
    dog_id: Annotated[int | None, Query(ge=1, le=MAX_ID)] = None,
) -> list[WeightOut]:
    """Newest first."""
    query = select(Weight).order_by(Weight.weighed_on.desc(), Weight.id.desc())
    if dog_id is not None:
        query = query.where(Weight.dog_id == dog_id)
    with reading(sessions) as session:
        return [WeightOut.model_validate(weight) for weight in session.scalars(query)]


@router.post("", status_code=201)
def add_weight(body: WeightIn, sessions: Sessions, today: Today) -> WeightOut:
    check_past("weighed_on", body.weighed_on, today)
    with writing(sessions) as session:
        find_dog(session, body.dog_id)
        weight = Weight(**body.model_dump())
        session.add(weight)
        session.flush()
        return WeightOut.model_validate(weight)


@router.get("/{id}")
def read_weight(id: PathId, sessions: Sessions) -> WeightOut:
    with reading(sessions) as session:
        return WeightOut.model_validate(find(session, Weight, id, "weight"))


@router.put("/{id}")
def change_weight(id: PathId, body: WeightChange, sessions: Sessions, today: Today) -> WeightOut:
    check_past("weighed_on", body.weighed_on, today)
    with writing(sessions) as session:
        weight = find(session, Weight, id, "weight")
        for field, value in body.model_dump().items():
            setattr(weight, field, value)
        session.flush()
        return WeightOut.model_validate(weight)


@router.delete("/{id}", status_code=204)
def remove_weight(id: PathId, sessions: Sessions) -> None:
    with writing(sessions) as session:
        session.delete(find(session, Weight, id, "weight"))
