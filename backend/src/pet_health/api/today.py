"""The Today screen's answer. What is urgent is decided here, never on the phone."""

from datetime import date
from typing import Literal

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import Session

from pet_health.api.common import Output, Sessions, Today
from pet_health.care import latest_events
from pet_health.db import reading
from pet_health.models import CareEvent, CareItem, Dog
from pet_health.rules import Status, counts_toward_ring, status_of, suggest_next_due
from pet_health.today import Due, group, headline

router = APIRouter(prefix="/api")

# How a vaccine shows on its dog's tile, in the order they are shown in. "missing" is one with no
# record or no due date.
Standing = Literal["current", "overdue", "missing"]
STANDINGS: tuple[Standing, ...] = ("current", "overdue", "missing")


class DogOut(Output):
    id: int
    name: str
    breed: str
    shots_ok: int
    shots_total: int
    # One for each vaccine. As many are current as `shots_ok` says.
    vaccines: list[Standing]


class EntryItemOut(Output):
    id: int
    dog_id: int
    dog_name: str
    suggested_next_due: date | None
    given_today: bool
    latest_event_id: int | None


class EntryOut(Output):
    kind: str
    name: str
    due: date | None
    days: int | None
    items: list[EntryItemOut]


class TodayOut(Output):
    today: date
    headline: str
    # The words at the end of the headline to color, if one thing is overdue.
    headline_late: str | None
    # The line under the headline, if nothing needs doing yet.
    headline_next: str | None
    dogs: list[DogOut]
    overdue: list[EntryOut]
    needs_date: list[EntryOut]
    upcoming: list[EntryOut]
    next_later: EntryOut | None


def _standing(status: Status, *, ever_given: bool) -> Standing:
    if counts_toward_ring(status, ever_given=ever_given):
        return "current"
    return "overdue" if status == Status.OVERDUE else "missing"


def _due(
    item: CareItem, dog: Dog, status: Status, today: date, latest: CareEvent | None, given_today: bool
) -> Due:
    repeat = suggested = None
    if item.kind == "med" and item.repeat_every is not None:
        repeat = (item.repeat_every, item.repeat_unit)
        suggested = suggest_next_due(today, *repeat)
    return Due(
        item_id=item.id,
        dog_id=dog.id,
        dog_name=dog.name,
        kind=item.kind,
        name=item.name,
        status=status,
        next_due=item.next_due,
        days=None if item.next_due is None else (item.next_due - today).days,
        suggested_next_due=suggested,
        repeat=repeat,
        given_today=given_today,
        latest_event_id=None if latest is None else latest.id,
    )


def _given_on(session: Session, item: CareItem, day: date) -> bool:
    of_day = select(CareEvent.id).where(CareEvent.care_item_id == item.id, CareEvent.given_on == day)
    return session.scalar(of_day.limit(1)) is not None


def _entry(items: list[Due]) -> EntryOut:
    first = items[0]
    return EntryOut(
        kind=first.kind,
        name=first.name,
        due=first.next_due,
        days=first.days,
        items=[
            EntryItemOut(
                id=item.item_id,
                dog_id=item.dog_id,
                dog_name=item.dog_name,
                suggested_next_due=item.suggested_next_due,
                given_today=item.given_today,
                latest_event_id=item.latest_event_id,
            )
            for item in items
        ],
    )


def _answer(session: Session, today: date) -> TodayOut:
    in_use = select(Dog).where(~Dog.archived).order_by(Dog.id)
    dogs = {dog.id: dog for dog in session.scalars(in_use)}
    vaccines: dict[int, list[Standing]] = {id: [] for id in dogs}
    items = []
    tracked = select(CareItem).join(Dog).where(CareItem.active, ~Dog.archived).order_by(CareItem.id)
    for item in session.scalars(tracked):
        latest = latest_events(session, item.id)
        ever_given = bool(latest)
        status = status_of(item.next_due, ever_given=ever_given, today=today)
        if item.kind == "shot":
            vaccines[item.dog_id].append(_standing(status, ever_given=ever_given))
        given_today = _given_on(session, item, today)
        last = latest[-1] if latest else None
        items.append(_due(item, dogs[item.dog_id], status, today, last, given_today))

    def entries(*statuses: Status) -> list[EntryOut]:
        return [_entry(each) for each in group([i for i in items if i.status in statuses])]

    later = entries(Status.CURRENT, Status.NOT_GIVEN)
    top = headline(items, today=today, dogs=len(dogs))
    return TodayOut(
        today=today,
        headline=top.text,
        headline_late=top.late,
        headline_next=top.then,
        dogs=[
            DogOut(
                id=dog.id,
                name=dog.name,
                breed=dog.breed,
                shots_ok=vaccines[dog.id].count("current"),
                shots_total=len(vaccines[dog.id]),
                vaccines=sorted(vaccines[dog.id], key=STANDINGS.index),
            )
            for dog in dogs.values()
        ],
        overdue=entries(Status.OVERDUE),
        needs_date=entries(Status.DATE_NEEDED),
        upcoming=entries(Status.DUE_SOON),
        next_later=later[0] if later else None,
    )


@router.get("/today")
def read_today(sessions: Sessions, today: Today) -> TodayOut:
    with reading(sessions) as session:
        return _answer(session, today)
