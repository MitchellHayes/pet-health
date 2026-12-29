"""What is urgent today: which items share an entry, and the headline over them."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

from pet_health.rules import Status

NUMBER_WORDS = ("One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine")
# What the app calls each kind.
NOUNS = {"shot": "vaccine", "med": "med"}


@dataclass(frozen=True)
class Due:
    """An active care item as it stands today."""

    item_id: int
    dog_id: int
    dog_name: str
    kind: str
    name: str
    status: Status
    next_due: date | None
    days: int | None
    suggested_next_due: date | None
    # How often a med repeats, as (every, unit). Only items that repeat alike share an entry.
    repeat: tuple[int, str] | None = None
    # Whether there is an event dated today. An entry never mixes those that have one and not.
    given_today: bool = False
    # Where a missing due date can be added. None if it was never given.
    latest_event_id: int | None = None


def group(items: Sequence[Due]) -> list[list[Due]]:
    """The entries to show, soonest first, then by name. Undated ones come last.

    One entry holds the same med for several dogs. Every other item has its own.
    """
    entries: list[list[Due]] = []
    for item in sorted(items, key=_urgency):
        for entry in entries:
            if _can_join(item, entry):
                entry.append(item)
                break
        else:
            entries.append([item])
    return entries


def headline(items: Sequence[Due], *, rings_full: bool) -> str:
    """The most urgent fact about the active items, in one line.

    `rings_full` is whether every dog has vaccines and all of them are current. Without that,
    having nothing due doesn't mean that everyone is up to date.
    """
    if not items:
        return "Nothing to track yet"

    overdue = [item for item in items if item.status == Status.OVERDUE]
    if overdue:
        return f"{_counted(overdue)} {'is' if len(overdue) == 1 else 'are'} overdue"

    due_today = [item for item in items if item.days == 0]
    if due_today:
        entries = group(due_today)
        if len(entries) == 1:
            return f"{entries[0][0].name} is due today"
        return f"{_counted(due_today)} are due today"

    undated = [item for item in items if item.status == Status.DATE_NEEDED]
    if undated:
        if len(undated) == 1:
            return f"{_counted(undated)} needs a due date"
        return f"{_counted(undated)} need due dates"

    soon = [item for item in items if item.status == Status.DUE_SOON]
    if soon:
        first = min(soon, key=_urgency)
        when = "tomorrow" if first.days == 1 else f"in {first.days} days"
        return f"{first.name} is due {when}"

    return "Everyone is up to date" if rings_full else "Nothing is due soon"


def _urgency(item: Due) -> tuple:
    return (item.next_due or date.max, item.name.casefold(), item.dog_id, item.item_id)


def _can_join(item: Due, entry: list[Due]) -> bool:
    first = entry[0]
    return (
        item.kind == first.kind == "med"
        and item.name.casefold() == first.name.casefold()
        and item.next_due == first.next_due
        and item.repeat == first.repeat
        and item.given_today == first.given_today
        and all(item.dog_id != other.dog_id for other in entry)
    )


def _counted(items: Sequence[Due]) -> str:
    """How many there are and of what, such as "Two meds"."""
    kinds = {item.kind for item in items}
    noun = NOUNS[kinds.pop()] if len(kinds) == 1 else "thing"
    count = len(items)
    number = NUMBER_WORDS[count - 1] if count <= len(NUMBER_WORDS) else str(count)
    return f"{number} {noun}{'' if count == 1 else 's'}"
