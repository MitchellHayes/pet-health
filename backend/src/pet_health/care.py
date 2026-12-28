"""What a care item's logged events say about it."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from pet_health.models import CareEvent, CareItem
from pet_health.rules import next_due_from


def latest_events(session: Session, item_id: int) -> list[CareEvent]:
    """Every event from the item's latest day, in the order they were added.

    Two events on one day are both real, so neither hides the other.
    """
    of_item = CareEvent.care_item_id == item_id
    latest = select(func.max(CareEvent.given_on)).where(of_item).scalar_subquery()
    query = select(CareEvent).where(of_item, CareEvent.given_on == latest).order_by(CareEvent.id)
    return list(session.scalars(query))


def recalculate(session: Session, item: CareItem) -> None:
    """Sets the item's next due date. Nothing else should set it."""
    events = [
        (event.given_on, event.next_due_as_printed)
        for event in latest_events(session, item.id)
    ]
    item.next_due = next_due_from(events, item.initial_next_due)
