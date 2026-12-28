"""Date rules: when a record is due, how soon, and how to suggest the next date."""

import calendar
from collections.abc import Iterable
from datetime import date, timedelta
from enum import StrEnum

DUE_SOON_DAYS = 30


class Status(StrEnum):
    OVERDUE = "overdue"
    DUE_SOON = "due_soon"
    CURRENT = "current"
    DATE_NEEDED = "date_needed"
    NOT_GIVEN = "not_given"


def status_of(next_due: date | None, *, ever_given: bool, today: date) -> Status:
    """Say where a record stands today.

    A record with no date can't be judged, so it asks for one. A record never given
    is "not_given" once its date is far off, since nothing is actually current yet.
    """
    if next_due is None:
        return Status.DATE_NEEDED
    if next_due < today:
        return Status.OVERDUE
    if (next_due - today).days <= DUE_SOON_DAYS:
        return Status.DUE_SOON
    return Status.CURRENT if ever_given else Status.NOT_GIVEN


def suggest_next_due(given_on: date, every: int, unit: str) -> date:
    """Suggest the next due date for a medication course.

    Never use this for a shot: a shot's next due date is whatever the vet or the
    label printed, not something to calculate.
    """
    if unit == "day":
        return given_on + timedelta(days=every)
    if unit == "week":
        return given_on + timedelta(weeks=every)
    if unit == "month":
        return _add_months(given_on, every)
    if unit == "year":
        return _add_months(given_on, 12 * every)
    raise ValueError("unit must be day, week, month or year")


def _add_months(start: date, months: int) -> date:
    """Move a date forward by whole months, stopping at the month's last day.

    January 31 plus one month is February 28 (or 29 in a leap year), not March 3.
    """
    index = start.month - 1 + months
    year = start.year + index // 12
    month = index % 12 + 1
    day = min(start.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def next_due_from(
    events: Iterable[tuple[date, date | None]], initial: date | None
) -> date | None:
    """Pick the next due date from a record's events, each given as (given_on, next_due).

    Only the most recent day counts: an older event can't change the answer. If that
    day has several dates printed, the earliest one wins, since it is the one to act
    on first. With no events at all, the record's initial date is used instead.
    """
    rows = list(events)
    if not rows:
        return initial
    latest = max(given_on for given_on, _ in rows)
    printed = [next_due for given_on, next_due in rows
               if given_on == latest and next_due is not None]
    return min(printed, default=None)


def counts_toward_ring(status: Status, *, ever_given: bool) -> bool:
    """Whether a shot fills its share of the dog's ring: given, and not past due."""
    return ever_given and status in (Status.DUE_SOON, Status.CURRENT)
