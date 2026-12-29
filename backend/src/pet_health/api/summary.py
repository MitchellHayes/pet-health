"""What Home Assistant can read: due dates and weights, and nothing else about a pet.

Whoever holds `HA_TOKEN` sees all of this, so clinics, notes, tag numbers and documents stay out.
"""

from datetime import date

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import Session

from pet_health.api.common import Output, Sessions, Today
from pet_health.db import reading
from pet_health.models import CareItem, Pet, Weight

router = APIRouter(prefix="/api")


class DueOut(Output):
    id: int
    name: str
    kind: str
    due: date
    # Below zero once it is overdue.
    days_left: int
    overdue: bool


class UndatedOut(Output):
    id: int
    name: str
    kind: str


class LatestWeightOut(Output):
    weight_lb: float
    weighed_on: date


class PetSummaryOut(Output):
    id: int
    name: str
    species: str
    # Every tracked item that has a date, the earliest first.
    due: list[DueOut]
    # Every tracked item without one, which can never come up as due.
    needs_date: list[UndatedOut]
    latest_weight: LatestWeightOut | None


class SummaryOut(Output):
    pets: list[PetSummaryOut]


def _due(session: Session, pet: Pet, today: date) -> list[DueOut]:
    dated = (
        select(CareItem)
        .where(CareItem.pet_id == pet.id, CareItem.active, CareItem.next_due.is_not(None))
        .order_by(CareItem.next_due, CareItem.id)
    )
    return [
        DueOut(
            id=item.id,
            name=item.name,
            kind=item.kind,
            due=item.next_due,
            days_left=(item.next_due - today).days,
            overdue=item.next_due < today,
        )
        for item in session.scalars(dated)
    ]


def _needs_date(session: Session, pet: Pet) -> list[UndatedOut]:
    undated = (
        select(CareItem)
        .where(CareItem.pet_id == pet.id, CareItem.active, CareItem.next_due.is_(None))
        .order_by(CareItem.id)
    )
    return [UndatedOut.model_validate(item) for item in session.scalars(undated)]


def _latest_weight(session: Session, pet: Pet) -> LatestWeightOut | None:
    newest_first = (
        select(Weight)
        .where(Weight.pet_id == pet.id)
        .order_by(Weight.weighed_on.desc(), Weight.id.desc())
    )
    weight = session.scalar(newest_first.limit(1))
    return None if weight is None else LatestWeightOut.model_validate(weight)


@router.get("/summary")
def read_summary(sessions: Sessions, today: Today) -> SummaryOut:
    with reading(sessions) as session:
        return SummaryOut(
            pets=[
                PetSummaryOut(
                    id=pet.id,
                    name=pet.name,
                    species=pet.species,
                    due=_due(session, pet, today),
                    needs_date=_needs_date(session, pet),
                    latest_weight=_latest_weight(session, pet),
                )
                for pet in session.scalars(select(Pet).where(~Pet.archived).order_by(Pet.id))
            ]
        )
