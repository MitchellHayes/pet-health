"""What is urgent today: which items share an entry, and the headline over them."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date

from pet_health.rules import DUE_SOON_DAYS, Status

NUMBER_WORDS = ("One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine")
# What the app calls each kind.
NOUNS = {"shot": "vaccine", "med": "med"}


@dataclass(frozen=True)
class Due:
    """An active care item as it stands today."""

    item_id: int
    pet_id: int
    pet_name: str
    # Items of a dog and a cat never share an entry.
    species: str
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


@dataclass(frozen=True)
class Headline:
    """What Today opens with."""

    text: str
    # The words at the end of the text that say how late the one overdue thing is.
    late: str | None = None
    # The line below, if nothing needs doing yet.
    then: str | None = None


def group(items: Sequence[Due]) -> list[list[Due]]:
    """The entries to show, soonest first, then by name. Undated ones come last.

    One entry holds the same med for several pets of one species. Every other item has its own.

    A dog and a cat never share one, because logging it is one tap for all of an entry, and some
    meds for dogs are toxic to cats.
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


def headline(items: Sequence[Due], *, today: date, pets: Mapping[str, int]) -> Headline:
    """The most urgent fact about the active items, in one sentence.

    It counts entries, not items: a med that several pets share is one thing to do. `pets` is how
    many there are of each species, to tell "both dogs" from two out of three.
    """
    if not items:
        return Headline("Nothing to track yet")

    overdue = group([item for item in items if item.status == Status.OVERDUE])
    if len(overdue) == 1:
        [entry] = overdue
        days = -entry[0].days
        late = f"{days} {'day' if days == 1 else 'days'} late"
        return Headline(f"{_whose(entry, pets)} {entry[0].name} is {late}", late=late)
    if overdue:
        return Headline(f"{_counted(overdue)} are overdue")

    due_today = group([item for item in items if item.days == 0])
    if len(due_today) == 1:
        [entry] = due_today
        return Headline(f"{_whose(entry, pets)} {entry[0].name} is due today")
    if due_today:
        return Headline(f"{_counted(due_today)} are due today")

    undated = group([item for item in items if item.next_due is None])
    if undated:
        needs = "needs a due date" if len(undated) == 1 else "need due dates"
        return Headline(f"{_counted(undated)} {needs}")

    # Everything left has a date to come.
    entries = group(items)
    first = entries[0][0]
    due_then = [entry for entry in entries if entry[0].next_due == first.next_due]
    if len(due_then) > 2:
        then = f"Then {_counted(due_then).lower()} are due."
    else:
        named = [f"{entry[0].name} for {_whom(entry, pets)}" for entry in due_then]
        then = f"Then it's {' and '.join(named)}."
    return Headline(f"Nothing due until {_day(first.next_due, today)}", then=then)


def _day(day: date, today: date) -> str:
    """`tomorrow`, `Friday`, `January 11`, or with its year if that could be mistaken."""
    days = (day - today).days
    if days == 1:
        return "tomorrow"
    # A week from now has the same name as today.
    if days < 7:
        return f"{day:%A}"
    written = f"{day:%B} {day.day}"
    return written if day.year == today.year or days <= DUE_SOON_DAYS else f"{written}, {day.year}"


def _whom(entry: list[Due], pets: Mapping[str, int]) -> str:
    """`Takumi`, `both dogs`, `all 3 cats`, or the names when it is only some of them."""
    if _is_all(entry, pets):
        noun = f"{entry[0].species}s"
        return f"both {noun}" if len(entry) == 2 else f"all {len(entry)} {noun}"
    *others, last = [item.pet_name for item in entry]
    return f"{', '.join(others)} and {last}" if others else last


def _is_all(entry: list[Due], pets: Mapping[str, int]) -> bool:
    """Whether it is for every pet of its species, and there are several."""
    return len(entry) > 1 and len(entry) == pets[entry[0].species]


def _whose(entry: list[Due], pets: Mapping[str, int]) -> str:
    """The same as the start of a sentence: `Takumi's` or `Both dogs'`."""
    whom = _whom(entry, pets)
    if _is_all(entry, pets):
        return f"{whom.capitalize()}'"
    return f"{whom}'s"


def _urgency(item: Due) -> tuple:
    return (item.next_due or date.max, item.name.casefold(), item.pet_id, item.item_id)


def _can_join(item: Due, entry: list[Due]) -> bool:
    first = entry[0]
    return (
        item.kind == first.kind == "med"
        and item.species == first.species
        and item.name.casefold() == first.name.casefold()
        and item.next_due == first.next_due
        and item.repeat == first.repeat
        and item.given_today == first.given_today
        and all(item.pet_id != other.pet_id for other in entry)
    )


def _counted(entries: Sequence[list[Due]]) -> str:
    """How many there are and of what, such as "Two meds"."""
    kinds = {entry[0].kind for entry in entries}
    noun = NOUNS[kinds.pop()] if len(kinds) == 1 else "thing"
    count = len(entries)
    number = NUMBER_WORDS[count - 1] if count <= len(NUMBER_WORDS) else str(count)
    return f"{number} {noun}{'' if count == 1 else 's'}"
