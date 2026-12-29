"""What Home Assistant can read: due dates and weights, and nothing else about a dog.

Whoever holds `HA_TOKEN` sees all of this, so clinics, notes, tag numbers and documents stay out.
"""

from datetime import date

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import Session

from pet_health.api.common import Output, Sessions, Today
from pet_health.db import reading
from pet_health.models import CareItem, Dog, Weight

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


class DogSummaryOut(Output):
    id: int
    name: str
    # Every tracked item that has a date, the earliest first.
    due: list[DueOut]
    # Every tracked item without one, which can never come up as due.
    needs_date: list[UndatedOut]
    latest_weight: LatestWeightOut | None


class SummaryOut(Output):
    dogs: list[DogSummaryOut]


def _due(session: Session, dog: Dog, today: date) -> list[DueOut]:
    dated = (
        select(CareItem)
        .where(CareItem.dog_id == dog.id, CareItem.active, CareItem.next_due.is_not(None))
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


def _needs_date(session: Session, dog: Dog) -> list[UndatedOut]:
    undated = (
        select(CareItem)
        .where(CareItem.dog_id == dog.id, CareItem.active, CareItem.next_due.is_(None))
        .order_by(CareItem.id)
    )
    return [UndatedOut.model_validate(item) for item in session.scalars(undated)]


def _latest_weight(session: Session, dog: Dog) -> LatestWeightOut | None:
    newest_first = (
        select(Weight)
        .where(Weight.dog_id == dog.id)
        .order_by(Weight.weighed_on.desc(), Weight.id.desc())
    )
    weight = session.scalar(newest_first.limit(1))
    return None if weight is None else LatestWeightOut.model_validate(weight)


@router.get("/summary")
def read_summary(sessions: Sessions, today: Today) -> SummaryOut:
    with reading(sessions) as session:
        return SummaryOut(
            dogs=[
                DogSummaryOut(
                    id=dog.id,
                    name=dog.name,
                    due=_due(session, dog, today),
                    needs_date=_needs_date(session, dog),
                    latest_weight=_latest_weight(session, dog),
                )
                for dog in session.scalars(select(Dog).where(~Dog.archived).order_by(Dog.id))
            ]
        )
