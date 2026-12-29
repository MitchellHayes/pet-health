"""The vaccine proof: what a front desk asks for, and nothing else."""

from datetime import date

from fastapi import APIRouter, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from pet_health.api.common import Output, PathId, Sessions, Today, find
from pet_health.api.documents import DocumentOut
from pet_health.care import latest_events
from pet_health.db import reading
from pet_health.models import CareItem, Dog
from pet_health.rules import Status, status_of

router = APIRouter(prefix="/api/dogs/{id}")


class ProofDogOut(Output):
    id: int
    name: str
    sex: str
    breed: str
    birth_date: date | None
    birth_date_is_estimate: bool


class ProofEventOut(Output):
    """Leaves out the clinic, the notes and who added it, which are nobody else's business."""

    id: int
    given_on: date
    next_due_as_printed: date | None
    tag_number: str | None
    document: DocumentOut | None


class VaccineOut(Output):
    item_id: int
    name: str
    is_rabies: bool
    next_due: date | None
    status: Status
    # Every event from the latest day it was given. Empty if it never was.
    events: list[ProofEventOut]


class ProofOut(Output):
    dog: ProofDogOut
    # With this, a phone can tell later what day it is where the dogs live.
    tz: str
    today: date
    vaccines: list[VaccineOut]


def _vaccine(session: Session, item: CareItem, today: date) -> VaccineOut:
    events = [ProofEventOut.model_validate(each) for each in latest_events(session, item.id)]
    if not item.is_rabies:
        # Only a rabies tag proves anything.
        for event in events:
            event.tag_number = None
    return VaccineOut(
        item_id=item.id,
        name=item.name,
        is_rabies=item.is_rabies,
        next_due=item.next_due,
        status=status_of(item.next_due, ever_given=bool(events), today=today),
        events=events,
    )


def proof_of(session: Session, dog_id: int, tz: str, today: date) -> ProofOut:
    """Every active vaccine, also one that is expired or was never given. Rabies is first."""
    dog = find(session, Dog, dog_id, "dog")
    query = select(CareItem).where(
        CareItem.dog_id == dog_id, CareItem.kind == "shot", CareItem.active
    )
    items = sorted(
        session.scalars(query),
        key=lambda item: (not item.is_rabies, item.name.casefold(), item.id),
    )
    return ProofOut(
        dog=ProofDogOut.model_validate(dog),
        tz=tz,
        today=today,
        vaccines=[_vaccine(session, item, today) for item in items],
    )


@router.get("/vaccine-proof")
def read_proof(id: PathId, request: Request, sessions: Sessions, today: Today) -> ProofOut:
    with reading(sessions) as session:
        return proof_of(session, id, request.app.state.settings.tz, today)
