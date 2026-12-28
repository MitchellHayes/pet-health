# Step 2: Records and Date Rules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tested API to create, read, update and delete dogs, care items, care events, visits and weights, where every due date and status follows the spec's rules.

**Architecture:** The date rules are pure functions in `rules.py` that take "today" as an argument. `care.py` applies them to the database. One router per resource lives in `api/`, sharing field types, error helpers and a "today" dependency. Every write runs in one `BEGIN IMMEDIATE` transaction that commits before the response is built.

**Tech Stack:** Python 3.13, FastAPI, Pydantic 2, SQLAlchemy 2, SQLite, pytest. No new dependencies and no migration.

**Spec:** `SPEC.md`, mainly "Data model", "Rules" and "API"

## Global Constraints

- All paths are relative to the repo root. Run backend commands from `backend/`.
- Dates with no time are stored and sent as `YYYY-MM-DD`. "Today" uses the `TZ` setting, never UTC.
- "**Never calculate a shot's next due date.**"
- "Two events for one item on the same day are both kept and both shown."
- All endpoints sit under `/api`, speak JSON and appear in the OpenAPI schema. The existing middleware handles access, `Origin` and `Cache-Control`.
- Mockup health data is fake: never seed it, and don't copy it into tests.
- Work directly on `main`. Tests must pass with `.venv/bin/pytest -q -W error`.

## Decisions made in this plan

- **Fifth status, `not_given`:** the spec says an item never given is never "current", but not what it is when its due date is over 30 days away. The mockups say "Not given yet", so it gets its own status. A never-given item due sooner is still `overdue` or `due_soon`.
- "Within 30 days" includes today and day 30.
- `next_due_as_printed` also holds the next date the user confirmed for a med. The server never fills it in. The client asks for a suggestion, shows it and sends back what the user chose.
- Suggestions count from `given_on`, not from the old due date.
- Updates are `PUT` with the whole record. `dog_id`, `kind` and `care_item_id` can't change after creation. To fix an event logged to the wrong item, delete it and add it again.
- Unknown fields are refused, so a client can't think it set `next_due` or `created_by`.
- Deleting a dog or care item that still has records gives 409. Retire an item with `active: false` instead.
- `document_id` and `photo_document_id` are returned but can't be set until uploads exist in step 4.
- Limits: dates given, visited, weighed or born run from 1990-01-01 to today. Due dates run from 1990-01-01 to 3,653 days after today. An event's next due date must be after `given_on`. Weight is over 0 and at most 300 lb. Names are up to 100 characters, notes 5,000 and other text 200.

**Left for later steps:** `GET /today`, the dog ring (rule 5) and showing field errors in the frontend (3); documents and vaccine proof (4); summary and calendar (5).

## Review Focus

1. Both people log the same med at the same moment: both events are kept and the due date reflects both (Task 4).
2. Late evening in New York is already tomorrow in UTC: today's date is accepted, tomorrow's is refused (Task 2).
3. An event's date is edited so that a different event becomes the latest: the due date follows (Task 4).
4. A blank or spaces-only name is refused, and a blank optional field is stored as null (Task 2).
5. An ID too large for SQLite gives 404 or 422, never a 500, and a number such as `0` is not accepted as a date (Tasks 2 and 3).

## File Structure

```
backend/src/pet_health/
  rules.py             pure date rules: status, suggestion, next due
  care.py              latest events and recalculation, against the database
  db.py                gains writing()
  app.py               gains the clock and the routers
  api/__init__.py      add_routes(app)
  api/common.py        field types, limits, errors, today
  api/dogs.py  api/care_items.py  api/care_events.py  api/visits.py  api/weights.py
backend/tests/
  test_rules.py  test_dogs.py  test_care_items.py  test_care_events.py
  test_visits.py  test_weights.py
```

---

### Task 1: Date rules

**Files:**
- Create: `backend/src/pet_health/rules.py`
- Test: `backend/tests/test_rules.py`

**Interfaces:**
- Produces: `DUE_SOON_DAYS = 30`
- Produces: `class Status(StrEnum)` with values `overdue`, `due_soon`, `current`, `date_needed`, `not_given`
- Produces: `status_of(next_due: date | None, *, ever_given: bool, today: date) -> Status`
- Produces: `suggest_next_due(given_on: date, every: int, unit: str) -> date`, with `unit` one of `day`, `week`, `month`, `year`
- Produces: `next_due_from(events: Iterable[tuple[date, date | None]], initial: date | None) -> date | None`, where each pair is `(given_on, next_due_as_printed)`

- [ ] **Step 1: Write the failing tests**

```python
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
```

- [ ] **Step 2: Run them and see them fail**

Run: `.venv/bin/pytest tests/test_rules.py -q`. Expected: import errors.

- [ ] **Step 3: Implement `rules.py`**

Use `calendar.monthrange` to cap the day for months and years. No imports from the rest of the package.

- [ ] **Step 4: Run all tests, then commit**

Run: `.venv/bin/pytest -q -W error`. Expected: all pass.
Commit: `feat: add the date rules`

---

### Task 2: Dogs, and the pieces every endpoint shares

**Files:**
- Create: `backend/src/pet_health/api/{__init__,common,dogs}.py`
- Modify: `backend/src/pet_health/{db,app}.py`, `backend/tests/{conftest,test_access}.py`
- Test: `backend/tests/test_dogs.py`

**Interfaces:**
- Changes: `create_app(settings, *, fetch=None, now: Callable[[], datetime] | None = None)`. Stored as `app.state.now`, defaulting to the current UTC time.
- Produces in `db.py`: `writing(sessions: sessionmaker[Session]) -> ContextManager[Session]`
- Produces in `api/__init__.py`: `add_routes(app: FastAPI) -> None`, called in `create_app` before `add_frontend`
- Produces in `api/common.py`:
  - `Input(BaseModel)` with `extra="forbid"`, and `Output(BaseModel)` with `from_attributes=True`
  - Field types `Day` (a date, from exactly `YYYY-MM-DD`), `Name`, `ShortText` and `Notes` (the last two are `str | None`), `Id` (1 to 2**63 - 1)
  - `PathId`, an `int` path parameter. `Sessions` and `Today`, `Annotated` dependencies giving `sessionmaker[Session]` and `date`
  - `invalid(field: str, message: str) -> RequestValidationError`, shaped like FastAPI's own errors with `loc` `("body", field)`
  - `check_past(field: str, value: date | None, today: date) -> None` and `check_due(field: str, value: date | None, today: date) -> None`, which raise `invalid(...)`
  - `find(session, model, id: int, label: str)`, which returns the row or raises 404 `{"detail": "That <label> no longer exists"}`
  - `find_dog(session, dog_id: int) -> Dog` for IDs in a body, raising `invalid("dog_id", "That dog no longer exists")`
  - `delete(session, row, conflict: str) -> None`, which flushes and turns `IntegrityError` into 409 with `conflict` as the detail
- Produces: `GET /api/dogs`, `POST /api/dogs` (201), `GET`, `PUT` and `DELETE /api/dogs/{id}` (204)
- Produces fixtures: `now`, an object with a settable `value: datetime`, starting at `2027-03-10T17:00:00+00:00` and passed to `create_app`; `api`, a `TestClient` with a valid JWT and `Origin`; `dog`, the JSON of one created dog

**Dog fields:** in: `name`, `sex` (`female` or `male`), `breed` (required, as a `Name`), `birth_date` (optional), `birth_date_is_estimate` (default false). Out: the same plus `id` and `photo_document_id`.

- [ ] **Step 1: Move the probe route**

The real `POST /api/dogs` would answer the access tests. In `conftest.py` and `test_access.py`, rename the probe `POST /api/dogs` to `POST /api/probe` everywhere. Run `.venv/bin/pytest -q -W error`. Expected: all pass.

- [ ] **Step 2: Write the failing tests**

- `test_crud`: create returns 201 with an `id`; list and get return the same record; `PUT` changes the name; delete returns 204 with no body; get then returns 404 `{"detail": "That dog no longer exists"}`.
- `test_list_is_in_the_order_added`.
- `test_text_is_tidied`: name `"  Rex  "` is stored as `"Rex"`.
- `test_bad_fields`: each change gives 422 with that field's name last in `detail[0]["loc"]`: `name` of `""`, `"   "` and 101 characters; `sex="other"`; `birth_date` of `0`, `"2027-03-11"` (tomorrow), `"1989-12-31"`, `"2027-02-29"` and `"2027-01-01T00:00:00"`; `photo_document_id=1`; `id=5`.
- `test_huge_ids`: `GET /api/dogs/{n}` for `2**63`, `0` and `-1` returns 404 or 422.
- `test_delete_with_records_is_refused`: with a weight added through the database, 409 `{"detail": "This dog still has records. Delete those first."}`, and the dog is still there.
- `test_schema_lists_the_endpoints`: `/api/openapi.json` contains `/api/dogs`.
- `test_today_is_local`, using `birth_date` as the probe:

```python
@pytest.mark.parametrize("utc, latest_allowed", [
    ("2027-03-11T04:59:59+00:00", "2027-03-10"),  # 23:59:59 in New York
    ("2027-03-11T05:00:00+00:00", "2027-03-11"),  # midnight in New York
    ("2027-07-01T03:59:59+00:00", "2027-06-30"),  # summer time
    ("2027-07-01T04:00:00+00:00", "2027-07-01"),
])
def test_today_is_local(api, now, utc, latest_allowed):
    now.value = datetime.fromisoformat(utc)
    day = date.fromisoformat(latest_allowed)
    dog = {"name": "Rex", "sex": "male", "breed": "Mixed"}
    good = api.post("/api/dogs", json=dog | {"birth_date": str(day)})
    bad = api.post("/api/dogs", json=dog | {"birth_date": str(day + timedelta(days=1))})
    assert (good.status_code, bad.status_code) == (201, 422)
```

- [ ] **Step 3: Run them and see them fail**

Run: `.venv/bin/pytest tests/test_dogs.py -q`. Expected: failures.

- [ ] **Step 4: Implement**

`writing` opens `sessions.begin()` and runs `BEGIN IMMEDIATE` on its connection before yielding, so a second writer waits instead of reading stale data:

```python
@contextmanager
def writing(sessions: sessionmaker[Session]) -> Iterator[Session]:
    with sessions.begin() as session:
        session.connection().exec_driver_sql("BEGIN IMMEDIATE")
        yield session
```

Use it as a `with` block inside each writing route. Don't make it a `yield` dependency: FastAPI may finish those after the response is sent, so a failed commit would look like a success. Flush and build the output model inside the block. Routes are plain `def`, so they run in threads. `Day` needs a before-validator, because Pydantic also accepts numbers and midnight datetimes as dates.

- [ ] **Step 5: Run all tests, then commit**

Run: `.venv/bin/pytest -q -W error`. Expected: all pass.
Commit: `feat: add the dogs API`

---

### Task 3: Care items

**Files:**
- Create: `backend/src/pet_health/care.py`, `backend/src/pet_health/api/care_items.py`
- Modify: `backend/src/pet_health/api/__init__.py`, `backend/tests/conftest.py`
- Test: `backend/tests/test_care_items.py`

**Interfaces:**
- Consumes: everything Tasks 1 and 2 produce.
- Produces in `care.py`: `latest_events(session: Session, item_id: int) -> list[CareEvent]`, every event from the item's latest `given_on`, ordered by `id`; `recalculate(session: Session, item: CareItem) -> None`, which sets `item.next_due` with `next_due_from`
- Produces in `api/care_items.py`: `EventOut`, with every `care_events` column
- Produces: `GET /api/care-items?dog_id=` (filter optional), `POST /api/care-items`, `GET`, `PUT` and `DELETE /api/care-items/{id}`
- Produces: `GET /api/care-items/{id}/suggested-next-due?given_on=YYYY-MM-DD -> {"next_due": date | null}`
- Produces fixtures `shot` and `med`: JSON of a shot with no dates, and of a med repeating every 1 month, both for `dog`

**Item fields:** in on create: `dog_id`, `kind`, `name`, `initial_next_due`, `repeat_every`, `repeat_unit`, `is_rabies` (default false), `active` (default true). In on update: the same without `dog_id` and `kind`. Out: all columns plus `status` and `latest_events: list[EventOut]`.

**Checks that depend on other fields** use `invalid(field, message)`:

| Case | Field | Message |
| --- | --- | --- |
| A repeat on a shot | `repeat_every` | `Only meds can repeat` |
| Only one repeat field set | the missing one | `Set both repeat fields, or neither` |
| Rabies on a med | `is_rabies` | `Only a shot can be a rabies shot` |
| Repeat below 1 or over 10 years (3650 days, 520 weeks, 120 months, 10 years) | `repeat_every` | `Must be between 1 and <limit>` |

- [ ] **Step 1: Write the failing tests**

- `test_crud`, as for dogs. The 404 detail is `That care item no longer exists`.
- `test_due_before_ever_given`: `initial_next_due="2027-03-20"` gives `next_due="2027-03-20"`, `status="due_soon"` and `latest_events=[]`.
- `test_no_date`: `status="date_needed"`.
- `test_far_date_never_given`: `initial_next_due="2027-09-01"` gives `status="not_given"`.
- `test_changing_the_first_due_date`: with no events, a `PUT` with a new `initial_next_due` moves `next_due`. With an event added through the database and `next_due` set to match it, `next_due` stays.
- `test_status_follows_the_clock`: an item due `2027-03-10` is `due_soon`, then `overdue` once `now.value` is `2027-03-11T05:00:00+00:00`, with no write in between.
- `test_cross_field_rules`: each row of the table above, on both `POST` and `PUT`, gives 422 with that field and message.
- `test_bad_fields`: 422 for a blank name, `kind="lab"`, an unknown `dog_id`, `dog_id=2**63`, `next_due` sent by the client, `kind` sent in a `PUT`, and `initial_next_due="2127-03-10"`. An overdue `initial_next_due="2027-01-01"` is accepted.
- `test_filter_by_dog`: two dogs with one item each; `?dog_id=` returns only that dog's, and no filter returns both.
- `test_suggestion`: the med with `given_on=2027-01-31` returns `2027-02-28`. A shot, and a med with no repeat, return `null`. An unknown item is 404.
- `test_delete_with_events_is_refused`: 409 `{"detail": "This item has been logged. Make it inactive instead."}`.

- [ ] **Step 2: Run them and see them fail**

Run: `.venv/bin/pytest tests/test_care_items.py -q`. Expected: failures.

- [ ] **Step 3: Implement**

Create and update both end by calling `recalculate`, so `next_due` is set in one place only. `status` is worked out on every read and never stored.

- [ ] **Step 4: Run all tests, then commit**

Run: `.venv/bin/pytest -q -W error`. Expected: all pass.
Commit: `feat: add the care items API`

---

### Task 4: Care events

**Files:**
- Create: `backend/src/pet_health/api/care_events.py`
- Modify: `backend/src/pet_health/api/__init__.py`
- Test: `backend/tests/test_care_events.py`

**Interfaces:**
- Consumes: `writing`, `recalculate`, `latest_events`, `EventOut`, `suggest_next_due` and the fixtures above.
- Produces: `GET /api/care-events?dog_id=&care_item_id=` (both filters optional; newest `given_on` first, then newest `id`), `POST /api/care-events`, `GET`, `PUT` and `DELETE /api/care-events/{id}`

**Event fields:** in on create: `care_item_id`, `given_on`, `next_due_as_printed`, `product`, `lot_number`, `tag_number`, `duration_label`, `clinic`, `notes`. In on update: the same without `care_item_id`. `created_by` comes from `request.state.user_email` and `created_at` from `app.state.now()`. An edit changes neither.

- [ ] **Step 1: Write the failing tests**

Each due date test reads the item back through `GET /api/care-items/{id}`.

- `test_crud`: includes `created_by == "a@example.com"`, which stays the same after a `PUT` by `b@example.com`. The 404 detail is `That record no longer exists`.
- `test_event_sets_the_due_date`: given `2027-03-01`, printed `2030-03-01`: `next_due` is `2030-03-01` and the status is `current`.
- `test_shot_without_a_printed_date`: `next_due` is null and the status is `date_needed`, even with `duration_label="3 years"` and an `initial_next_due`.
- `test_med_date_is_never_filled_in`: a repeating med logged with no next date is `date_needed`.
- `test_older_event_changes_nothing`: adding one from 2026 leaves `next_due` alone.
- `test_two_events_on_one_day`:

```python
def test_two_events_on_one_day(api, shot):
    def add(due, clinic):
        body = {"care_item_id": shot["id"], "given_on": "2027-03-01",
                "next_due_as_printed": due, "clinic": clinic}
        return api.post("/api/care-events", json=body).json()

    first, second = add("2028-03-01", "North"), add("2030-03-01", "South")
    item = api.get(f"/api/care-items/{shot['id']}").json()
    assert item["latest_events"] == [first, second]
    assert item["next_due"] == "2028-03-01"

    listed = api.get(f"/api/care-events?care_item_id={shot['id']}").json()
    assert listed == [second, first]

    assert api.delete(f"/api/care-events/{first['id']}").status_code == 204
    item = api.get(f"/api/care-items/{shot['id']}").json()
    assert item["latest_events"] == [second]
    assert item["next_due"] == "2030-03-01"
```

- `test_editing_dates_moves_the_due_date`: with events from January and February, changing January's `given_on` to March makes its due date the item's. Changing it back restores February's.
- `test_undo_returns_to_the_first_due_date`: deleting the only event sets `next_due` back to `initial_next_due`, and `latest_events` is empty.
- `test_bad_fields`: 422 for `given_on` of tomorrow and of `1989-12-31`; `next_due_as_printed` equal to `given_on`, before it, and `2127-03-10`; an unknown `care_item_id`; `created_by` and `document_id` sent by the client. After each, no event exists and the item is unchanged. The message for a due date that is too early is `Must be after the date it was given`.
- `test_blank_optional_text_is_null`: `clinic="  "` is stored as null.
- `test_filters`: by dog and by item, with two dogs.
- `test_two_people_at_once`: eight threads, each with its own `TestClient`, start together on a `threading.Barrier` and log the same med for `2027-03-01` with next dates from `2027-04-01` to `2027-04-08`. All return 201, eight events exist and `next_due` is `2027-04-01`.
- `test_failure_saves_nothing`: with `recalculate` patched to raise, the `POST` fails and no event exists. Use `TestClient(app, raise_server_exceptions=False)`.

- [ ] **Step 2: Run them and see them fail**

Run: `.venv/bin/pytest tests/test_care_events.py -q`. Expected: failures.

- [ ] **Step 3: Implement**

Create, update and delete each write the event, flush, then call `recalculate` in the same `writing` block. An unknown `care_item_id` in the body is `invalid("care_item_id", "That care item no longer exists")`.

- [ ] **Step 4: Run all tests, then commit**

Run: `.venv/bin/pytest -q -W error`. Expected: all pass.
Commit: `feat: add the care events API`

---

### Task 5: Visits and weights

**Files:**
- Create: `backend/src/pet_health/api/{visits,weights}.py`
- Modify: `backend/src/pet_health/api/__init__.py`
- Test: `backend/tests/{test_visits,test_weights}.py`

**Interfaces:**
- Consumes: `api/common.py`, `writing` and the fixtures above.
- Produces: `GET /api/visits?dog_id=` and `GET /api/weights?dog_id=` (filter optional; newest date first, then newest `id`), `POST` on both, and `GET`, `PUT` and `DELETE` on `/api/visits/{id}` and `/api/weights/{id}`

**Fields:** a visit takes `dog_id`, `visited_on`, `clinic`, `reason` (a `ShortText`) and `notes`, and also returns `id` and `document_id`. A weight takes `dog_id`, `weighed_on` and `weight_lb`, and also returns `id`. `dog_id` can't be sent in a `PUT`.

- [ ] **Step 1: Write the failing tests**

In both files:

- `test_crud`, with 404 details `That visit no longer exists` and `That weight no longer exists`.
- `test_newest_first`: added out of order, listed by date. Two on one day are both listed, the later one added first.
- `test_filter_by_dog`.
- `test_bad_fields`: 422 for a date of tomorrow, a missing date, an unknown `dog_id` and `dog_id` in a `PUT`. For weights also `0`, `-1`, `300.1`, `"heavy"` and the raw JSON body value `NaN`. `300` and `12.4` are accepted and returned exactly.

- [ ] **Step 2: Run them and see them fail**

Run: `.venv/bin/pytest tests/test_visits.py tests/test_weights.py -q`. Expected: failures.

- [ ] **Step 3: Implement both routers**

Use `allow_inf_nan=False` on `weight_lb`. A 422 for `NaN` must itself be valid JSON: FastAPI's default error repeats the input, which can't be encoded. If that makes it a 500, add a `RequestValidationError` handler in `api/common.py` that leaves `input` out of every error, and register it in `add_routes`.

- [ ] **Step 4: Run all tests, then commit**

Run: `.venv/bin/pytest -q -W error`. Expected: all pass.
Commit: `feat: add the visits and weights APIs`

- [ ] **Step 5: Check it by hand**

With the README's dev setup and a new, empty `DATA_DIR` in a temporary folder, use `curl` with `Origin: http://localhost:5173` to add a dog and a monthly med, ask for a suggestion, and log the med twice for today with different next dates. The item shows both events and the earlier date. Delete both events and the item returns to its first due date.

---

## Step 2 is done when

- [ ] The whole backend suite passes with `-W error`.
- [ ] Tests cover today, yesterday, 30 days out, month ends, leap years and the hours around midnight.
- [ ] A shot with no printed due date is `date_needed`, not a guess.
- [ ] Two events on one day are both returned, and the item uses the earlier due date.
- [ ] Stop here for review before step 3.
