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
    dog_id: int = 1,
    item_id: int = 1,
    repeat: tuple[int, str] | None = None,
    given_today: bool = False,
) -> Due:
    next_due = None if days is None else TODAY + timedelta(days=days)
    return Due(
        item_id=item_id,
        dog_id=dog_id,
        dog_name=f"Dog {dog_id}",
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


@pytest.mark.parametrize(
    ("items", "expected"),
    [
        ([], "Nothing to track yet"),
        ([due(-1)], "One vaccine is overdue"),
        ([due(-1, "med", dog_id=1), due(-1, "med", dog_id=2)], "Two meds are overdue"),
        ([due(-1), due(-2), due(-3, "med")], "Three things are overdue"),
        ([due(-1)] * 9, "Nine vaccines are overdue"),
        ([due(-1)] * 10, "10 vaccines are overdue"),
        ([due(None), due(0), due(4), due(100), due(-1)], "One vaccine is overdue"),
        ([due(0, name="Rabies"), due(None), due(4)], "Rabies is due today"),
        (
            [due(0, "med", "Chew", dog_id=1, repeat=MONTHLY),
             due(0, "med", "chew", dog_id=2, repeat=MONTHLY)],
            "Chew is due today",
        ),
        ([due(0), due(0, "med", "Chew")], "Two things are due today"),
        ([due(0, name="Rabies"), due(0)], "Two vaccines are due today"),
        (
            [due(0, "med", "Chew", dog_id=1), due(0, "med", "Chew", dog_id=2), due(0)],
            "Three things are due today",
        ),
        ([due(None), due(4)], "One vaccine needs a due date"),
        ([due(None, "med")], "One med needs a due date"),
        ([due(None), due(None, "med")], "Two things need due dates"),
        ([due(None), due(None)], "Two vaccines need due dates"),
        ([due(9), due(4, name="Rabies"), due(100)], "Rabies is due in 4 days"),
        ([due(1, name="Rabies")], "Rabies is due tomorrow"),
        ([due(30, name="Rabies")], "Rabies is due in 30 days"),
        ([due(31), due(200)], "Everyone is up to date"),
    ],
)
def test_headline(items, expected):
    assert headline(items, rings_full=True) == expected


def test_nothing_due_is_not_up_to_date_while_a_ring_has_a_gap():
    assert headline([due(200)], rings_full=False) == "Nothing is due soon"
    # Anything more urgent still comes first.
    assert headline([due(200), due(-1)], rings_full=False) == "One vaccine is overdue"


def chew(dog_id: int, **fields) -> Due:
    fields = {"kind": "med", "name": "Chew", "repeat": MONTHLY, "item_id": dog_id} | fields
    return due(dog_id=dog_id, **fields)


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
    ],
)
def test_not_grouped(other):
    assert group([chew(1), other]) == [[chew(1)], [other]]


def test_shots_never_share():
    first, second = due(dog_id=1), due(dog_id=2, item_id=2)
    assert group([first, second]) == [[first], [second]]


def test_a_second_item_of_one_dog_starts_its_own_entry():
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
        due(kind="med", dog_id=1, item_id=1, given_today=True),
        due(kind="med", dog_id=2, item_id=2),
    ]
    assert [len(entry) for entry in group(items)] == [1, 1]
