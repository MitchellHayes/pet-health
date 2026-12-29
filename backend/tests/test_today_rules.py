from collections import Counter
from dataclasses import replace
from datetime import date, timedelta

import pytest

from pet_health.rules import Status, counts_toward_ring, status_of
from pet_health.today import Due, group, headline

TODAY = date(2027, 3, 10)
MONTHLY = (1, "month")


def due(
    days: int | None = 4,
    kind: str = "shot",
    name: str = "DHPP",
    pet_id: int = 1,
    item_id: int = 1,
    repeat: tuple[int, str] | None = None,
    given_today: bool = False,
    species: str = "dog",
) -> Due:
    next_due = None if days is None else TODAY + timedelta(days=days)
    return Due(
        item_id=item_id,
        pet_id=pet_id,
        pet_name=f"Pet {pet_id}",
        species=species,
        kind=kind,
        name=name,
        status=status_of(next_due, ever_given=True, today=TODAY),
        next_due=next_due,
        days=days,
        suggested_next_due=None,
        repeat=repeat,
        given_today=given_today,
    )


@pytest.mark.parametrize(
    ("status", "ever_given", "counts"),
    [
        (Status.DUE_SOON, True, True),
        (Status.CURRENT, True, True),
        (Status.OVERDUE, True, False),
        (Status.DATE_NEEDED, True, False),
        *[(status, False, False) for status in Status],
    ],
)
def test_ring(status, ever_given, counts):
    assert counts_toward_ring(status, ever_given=ever_given) is counts


def pair(days: int | None, name: str = "Chew") -> list[Due]:
    """A med that both dogs share."""
    return [due(days, "med", name, pet_id=pet, item_id=pet, repeat=MONTHLY) for pet in (1, 2)]


@pytest.mark.parametrize(
    ("items", "expected"),
    [
        ([], "Nothing to track yet"),
        ([due(-6)], "Pet 1's DHPP is 6 days late"),
        ([due(-1)], "Pet 1's DHPP is 1 day late"),
        (pair(-2), "Both dogs' Chew is 2 days late"),
        # A shared med is one thing to do.
        ([*pair(-2), due(-1)], "Two things are overdue"),
        ([*pair(-2), *pair(-1, "Drops")], "Two meds are overdue"),
        ([due(-1), due(-2), due(-3, "med")], "Three things are overdue"),
        ([due(-1)] * 9, "Nine vaccines are overdue"),
        ([due(-1)] * 10, "10 vaccines are overdue"),
        ([due(None), due(0), due(4), due(100), due(-1)], "Pet 1's DHPP is 1 day late"),
        ([due(0, name="Rabies"), due(None), due(4)], "Pet 1's Rabies is due today"),
        (pair(0), "Both dogs' Chew is due today"),
        ([due(0), due(0, "med", "Chew")], "Two things are due today"),
        ([due(0, name="Rabies"), due(0)], "Two vaccines are due today"),
        ([*pair(0), due(0)], "Two things are due today"),
        ([due(None), due(4)], "One vaccine needs a due date"),
        ([due(None, "med")], "One med needs a due date"),
        (pair(None), "One med needs a due date"),
        ([due(None), due(None, "med")], "Two things need due dates"),
        ([due(None), due(None)], "Two vaccines need due dates"),
        # Today is a Wednesday, and so is the day a week from now.
        ([due(9), due(1), due(100)], "Nothing due until tomorrow"),
        ([due(2)], "Nothing due until Friday"),
        ([due(6)], "Nothing due until Tuesday"),
        ([due(7)], "Nothing due until March 17"),
        ([due(30)], "Nothing due until April 9"),
        ([due(31)], "Nothing due until April 10"),
        ([due(296)], "Nothing due until December 31"),
        ([due(297)], "Nothing due until January 1, 2028"),
    ],
)
def test_headline(items, expected):
    top = headline(items, today=TODAY, pets=Counter(dog=2))
    assert top.text == expected
    # Only the one overdue thing has a part to color, and it ends the sentence.
    assert (top.late is not None) == expected.endswith(" late")
    assert expected.endswith(top.late or "")
    assert (top.then is not None) == expected.startswith("Nothing due until")


@pytest.mark.parametrize(
    ("day", "days", "expected"),
    [
        # As the list shows it: next month can't be mistaken for another year's.
        (date(2026, 12, 28), 14, "Nothing due until January 11"),
        (date(2026, 12, 28), 31, "Nothing due until January 28, 2027"),
    ],
)
def test_headline_into_the_next_year(day, days, expected):
    next_due = day + timedelta(days=days)
    status = status_of(next_due, ever_given=True, today=day)
    item = replace(due(), next_due=next_due, days=days, status=status)
    assert headline([item], today=day, pets=Counter(dog=1)).text == expected


@pytest.mark.parametrize(
    ("items", "pets", "expected"),
    [
        ([due(2, name="Rabies"), due(3)], 2, "Then it's Rabies for Pet 1."),
        (pair(2), 2, "Then it's Chew for both dogs."),
        (pair(2), 3, "Then it's Chew for Pet 1 and Pet 2."),
        ([*pair(2), due(2, name="Rabies")], 2, "Then it's Chew for both dogs and Rabies for Pet 1."),
        ([*pair(2), due(2), due(2, name="Rabies")], 2, "Then three things are due."),
        # A date far off, for a vaccine that was never given.
        (
            [replace(due(200, name="Rabies"), status=Status.NOT_GIVEN)],
            2,
            "Then it's Rabies for Pet 1.",
        ),
    ],
)
def test_what_comes_next(items, pets, expected):
    assert headline(items, today=TODAY, pets=Counter(dog=pets)).then == expected


@pytest.mark.parametrize(
    ("shared_by", "pets", "expected"),
    [
        (2, 3, "Pet 1 and Pet 2's Chew is 2 days late"),
        (3, 3, "All 3 dogs' Chew is 2 days late"),
        (3, 4, "Pet 1, Pet 2 and Pet 3's Chew is 2 days late"),
    ],
)
def test_whose_it_is(shared_by, pets, expected):
    items = [chew(pet_id, days=-2) for pet_id in range(1, shared_by + 1)]
    assert headline(items, today=TODAY, pets=Counter(dog=pets)).text == expected


def chew(pet_id: int, **fields) -> Due:
    fields = {"kind": "med", "name": "Chew", "repeat": MONTHLY, "item_id": pet_id} | fields
    return due(pet_id=pet_id, **fields)


def test_group():
    pair = [chew(1), chew(2, name="CHEW")]
    assert group(pair) == [pair]


@pytest.mark.parametrize(
    "other",
    [
        chew(2, days=5),
        chew(2, repeat=(3, "month")),
        chew(2, repeat=None),
        chew(1, item_id=2),
        chew(2, name="Drops"),
        chew(2, kind="shot", repeat=None),
        # Some meds for dogs are toxic to cats, and one tap logs all of an entry.
        chew(2, species="cat"),
    ],
)
def test_not_grouped(other):
    assert group([chew(1), other]) == [[chew(1)], [other]]


def test_shots_never_share():
    first, second = due(pet_id=1), due(pet_id=2, item_id=2)
    assert group([first, second]) == [[first], [second]]


def test_a_second_item_of_one_pet_starts_its_own_entry():
    first, extra, other = chew(1), chew(1, item_id=3), chew(2)
    assert group([first, extra, other]) == [[first, other], [extra]]


def test_entries_are_soonest_first_then_by_name():
    undated = due(None, name="Aaa")
    later = due(5, name="Aaa")
    second = due(2, name="beta")
    first = due(2, name="Alpha")
    assert group([undated, later, second, first]) == [[first], [second], [later], [undated]]


def test_given_today_does_not_share_with_not_given():
    items = [
        due(kind="med", pet_id=1, item_id=1, given_today=True),
        due(kind="med", pet_id=2, item_id=2),
    ]
    assert [len(entry) for entry in group(items)] == [1, 1]


@pytest.mark.parametrize(
    ("items", "pets", "expected"),
    [
        # All of the dogs are "both dogs", whatever else there is.
        ([chew(1), chew(2)], {"dog": 2, "cat": 3}, "Then it's Chew for both dogs."),
        (
            [chew(1), chew(2), *(chew(id, species="cat") for id in (3, 4, 5))],
            {"dog": 2, "cat": 3},
            "Then it's Chew for both dogs and Chew for all 3 cats.",
        ),
        (
            [chew(1), chew(2, species="cat")],
            {"dog": 1, "cat": 1},
            "Then it's Chew for Pet 1 and Chew for Pet 2.",
        ),
        ([chew(id, species="cat") for id in (1, 2)], {"cat": 3}, "Then it's Chew for Pet 1 and Pet 2."),
    ],
)
def test_dogs_and_cats_are_named_apart(items, pets, expected):
    assert headline(items, today=TODAY, pets=Counter(pets)).then == expected
