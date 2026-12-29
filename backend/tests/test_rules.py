import json
from datetime import date

import pytest

from pet_health.config import REPO_ROOT
from pet_health.rules import next_due_from, status_of, suggest_next_due

# The phone works out statuses too, so its tests run these same cases.
CASES = json.loads((REPO_ROOT / "shared" / "status-cases.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=[case["name"] for case in CASES])
def test_status(case):
    next_due = case["next_due"] and date.fromisoformat(case["next_due"])
    today = date.fromisoformat(case["today"])
    assert status_of(next_due, ever_given=case["ever_given"], today=today) == case["status"]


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
