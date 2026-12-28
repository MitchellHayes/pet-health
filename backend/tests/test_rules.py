from datetime import date

import pytest

from pet_health.rules import next_due_from, status_of, suggest_next_due

TODAY = date(2027, 3, 10)


@pytest.mark.parametrize("next_due, ever_given, expected", [
    (date(2027, 3, 9), True, "overdue"),
    (date(2027, 3, 10), True, "due_soon"),
    (date(2027, 4, 9), True, "due_soon"),    # day 30
    (date(2027, 4, 10), True, "current"),    # day 31
    (None, True, "date_needed"),
    (date(2027, 3, 9), False, "overdue"),
    (date(2027, 4, 9), False, "due_soon"),
    (date(2027, 4, 10), False, "not_given"),
    (None, False, "date_needed"),
])
def test_status(next_due, ever_given, expected):
    assert status_of(next_due, ever_given=ever_given, today=TODAY) == expected


@pytest.mark.parametrize("given, every, unit, expected", [
    ("2027-01-31", 1, "month", "2027-02-28"),
    ("2028-01-31", 1, "month", "2028-02-29"),
    ("2027-02-28", 1, "month", "2027-03-28"),
    ("2027-10-31", 4, "month", "2028-02-29"),
    ("2027-12-15", 1, "month", "2028-01-15"),
    ("2028-02-29", 1, "year", "2029-02-28"),
    ("2028-02-29", 4, "year", "2032-02-29"),
    ("2028-02-28", 1, "day", "2028-02-29"),
    ("2027-12-25", 2, "week", "2028-01-08"),
])
def test_suggestion(given, every, unit, expected):
    result = suggest_next_due(date.fromisoformat(given), every, unit)
    assert result == date.fromisoformat(expected)


def test_unknown_unit_is_refused():
    with pytest.raises(ValueError, match="unit"):
        suggest_next_due(date(2027, 1, 1), 1, "fortnight")


OLD, NEW = date(2027, 1, 1), date(2027, 2, 1)
EARLY, LATE, INITIAL = date(2028, 1, 1), date(2028, 6, 1), date(2027, 5, 5)


@pytest.mark.parametrize("events, expected", [
    ([], INITIAL),
    ([(NEW, LATE)], LATE),
    ([(NEW, LATE), (OLD, EARLY)], LATE),   # an older event changes nothing
    ([(NEW, None), (OLD, EARLY)], None),   # nor does it fill a gap
    ([(NEW, LATE), (NEW, EARLY)], EARLY),  # same day: the earliest
    ([(NEW, EARLY), (NEW, LATE)], EARLY),  # in either order
    ([(NEW, None), (NEW, LATE)], LATE),    # same day: the only date there is
    ([(NEW, None), (NEW, None)], None),
])
def test_next_due(events, expected):
    assert next_due_from(events, INITIAL) == expected
