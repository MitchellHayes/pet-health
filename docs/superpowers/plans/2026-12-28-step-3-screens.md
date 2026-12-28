# Step 3: Today, Dog Profile and Add Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two people can set up their dogs on a phone, see what is due, log a shot, med, visit or weight in under a minute, and correct mistakes, in light and dark.

**Architecture:** One new endpoint, `GET /api/today`, decides what is urgent, so the phone never repeats the date rules. The frontend is a small React app: one stylesheet of tokens, a thin data hook over `apiFetch`, and forms shared between setup, adding, editing and settings. Playwright drives the built app against a real backend with a temporary database.

**Tech Stack:** As before, plus `react-router` 8, `@fontsource-variable/figtree`, and for tests `@playwright/test` and `@axe-core/playwright`. No component, form, chart, state or CSS library.

**Spec:** `SPEC.md`, mainly "Rules", "Screens", "Look", "Accessibility" and "When the Access session expires"

**Mockups:** `Main`, `TodayDark`, `Takumi`, `TakumiDark`, `Add`, `AddDark` in `mockups/`. Read them as source for markup, sizes and colors.

## Before you start

The person running this must install the browser's system libraries once, because it needs their password:

```bash
sudo env "PATH=$PATH" npx playwright@1.66.1 install-deps chromium
```

Without it every Playwright test fails to launch. That is a blocker to report, not a reason to skip the tests.

## Global Constraints

- All paths are relative to the repo root. Run frontend commands from `frontend/` and backend commands from `backend/`.
- "Match their layout and look." "Where a mockup and this spec disagree, the spec wins." Mockup health data is fake: never seed it, and don't copy it into tests.
- "**Never calculate a shot's next due date.**" The phone calculates no due dates at all. Suggestions come from the server.
- "Two events for one item on the same day are both kept and both shown", with who added each.
- "Hide the Labs tab, the Lab form and every link to labs until phase 2."
- "No third-party requests at runtime." The font is served by the app.
- "Font: Figtree 400 to 700. Card radius 20 to 24px. Page gutter 20px. Nothing below 13px."
- "Meet WCAG 2.2 AA in both themes." "Status always has words and an icon, never color alone." "Touch targets are at least 44px. Keyboard focus is always visible."
- "Every field has a real label. Errors say what to fix and are announced."
- "Respect Reduce Motion and larger text sizes." "On wide screens, cap the content width": 480px, centered.
- Every update is a `PUT` of the whole record, fetched fresh when its form opens.
- Work directly on `main`. Backend tests pass with `.venv/bin/pytest -q -W error`; `npm test` and `npm run build` pass before every frontend commit.

## Decisions made in this plan

- **Setup and part of Settings are in this step.** The build order doesn't place them, but no other screen works without dogs and due dates. Settings gets dogs, care items and theme now. The calendar URL and backup status come in step 5.
- **Hidden until step 4:** the Proof tab, the "Vaccine proof" tile and "Attach a photo or PDF". The tab bar shows Today, Add and Dogs, with Add in the middle.
- **Editing and deleting** happen on a record's own screen, opened from the dog's profile.
- **Shots and meds are picked from the dog's list,** not typed, so "Rabies" and "rabies " can't become two items. A new one is added in place.
- **"Mark given"** is offered only for meds that repeat. Everything else gets "Log it", which opens the Add form filled in.
- **Items with no due date appear on Today** under "Needs a due date", because a shot with no date would otherwise never surface.
- **Same med, same due date, both dogs:** one row. Shots always get a row per dog.
- **Dog pictures** are the two mockup drawings, chosen by the names Takumi and Enzo. Any other dog gets its first letter. Photos come in step 4.
- **Enzo's color** is `#D9B5A2`. The spec only gives Takumi's.
- **"Sign in again"** goes to a new `GET /api/sign-in`, which redirects to `/`. It takes no return address, so it can't be used to send someone to another site. The app remembers the page itself.

**Left for later steps:** service worker, manifest, offline, uploads, proof (4); calendar and backup settings (5).

## Review Focus

1. Your partner logged the chew five minutes ago and your Today screen is stale: "Mark given" must not log a second dose (Task 5).
2. "Mark given" for both dogs saves one and fails on the other: the screen says so, and a retry logs only the missing dog (Task 5).
3. `2027-01-01` shows as Jan 1 on a phone in any time zone, never Dec 31 (Task 3).
4. The session expires while a form is half filled: after signing in, the form is back as it was (Task 6).
5. A long name, 200% text or a 320px screen wraps instead of cutting off or scrolling sideways (Task 8).

## File Structure

```
backend/src/pet_health/
  today.py            grouping and headline, pure functions
  rules.py            gains counts_toward_ring
  api/today.py        GET /api/today
  api/session.py      GET /api/sign-in
  api/common.py       plain-language field errors
frontend/
  playwright.config.ts
  e2e/server.mjs      starts the app on a temporary database
  e2e/helpers.ts      reset, seeding, axe check
  e2e/*.spec.ts
  src/styles/tokens.css  src/styles/base.css
  src/api.ts  src/types.ts  src/useLoad.ts
  src/dates.ts  src/words.ts  src/storage.ts  src/theme.ts  src/session.tsx
  src/components/     Layout, Message, DogFace, Ring, StatusMark, Field, DogPicker, ConfirmDialog
  src/forms/          DogForm, ItemForm, EventForm, VisitForm, WeightForm
  src/screens/        Today, Dog, Add, Edit, Setup, Settings
```

---

### Task 1: Error messages people can read

**Files:**
- Modify: `backend/src/pet_health/api/common.py`
- Test: `backend/tests/test_messages.py`

**Interfaces:**
- Produces: 422 answers keep the shape `{"detail": [{"type", "loc", "msg"}]}`. Only `msg` changes.

- [ ] **Step 1: Write the failing test**

`test_messages`, parametrized through the real endpoints, checks the exact `msg`:

| Input | `msg` |
| --- | --- |
| a field left out, a blank name | `Fill this in` |
| a name of 101 characters | `Use 100 characters or fewer` |
| date `""` or `"soon"` | `Enter a date as YYYY-MM-DD` |
| date `"2027-02-30"` | `That date doesn't exist` |
| weight `"heavy"` | `Enter a number` |
| weight `0` | `Must be more than 0` |
| weight `301` | `Must be 300 or less` |
| `sex="other"` | `Choose one of the options` |

Also: messages from `invalid()` come through unchanged, and no message starts with `Value error`.

- [ ] **Step 2: Run it and see it fail**

Run: `.venv/bin/pytest tests/test_messages.py -q`. Expected: failures on the wording.

- [ ] **Step 3: Implement in `answer_invalid`**

Map by error `type`, taking limits from `ctx`. An unmapped type keeps its message without the `Value error, ` prefix.

- [ ] **Step 4: Run all tests, then commit**

Commit: `feat: write field errors in plain language`

---

### Task 2: What is urgent today

**Files:**
- Create: `backend/src/pet_health/today.py`, `backend/src/pet_health/api/{today,session}.py`
- Modify: `backend/src/pet_health/rules.py`, `backend/src/pet_health/api/__init__.py`
- Test: `backend/tests/{test_today_rules,test_today,test_sign_in}.py`

**Interfaces:**
- Consumes: `reading`, `latest_events`, `status_of`, `suggest_next_due`, `Today`, `Sessions`.
- Produces in `rules.py`: `counts_toward_ring(status: Status, *, ever_given: bool) -> bool`
- Produces in `today.py`: `@dataclass(frozen=True) class Due` with `item_id: int`, `dog_id: int`, `dog_name: str`, `kind: str`, `name: str`, `status: Status`, `next_due: date | None`, `days: int | None`, `suggested_next_due: date | None`; `group(items: Sequence[Due]) -> list[list[Due]]`; `headline(items: Sequence[Due]) -> str`
- Produces: `GET /api/sign-in`, a 303 to `/`
- Produces: `GET /api/today`:

```
{ today: date, headline: str,
  dogs: [{id, name, breed, shots_ok: int, shots_total: int}],
  overdue: [Entry], needs_date: [Entry], upcoming: [Entry], next_later: Entry | null }
Entry = { kind, name, due: date | null, days: int | null,
          items: [{id, dog_id, dog_name, suggested_next_due: date | null}] }
```

**Rules**
- Only active items count. `days` is `next_due - today`, negative when overdue.
- `overdue`, `needs_date` and `upcoming` hold statuses `overdue`, `date_needed` and `due_soon`, soonest first, then by name. `next_later` is the soonest `current` or `not_given` entry.
- Meds with the same name (ignoring case), due date and repeat share an entry when they belong to different dogs. Shots never share.
- `suggested_next_due` is set only for meds that repeat, counted from today.

**Headline:** the first that applies. Counts are of items, so one chew overdue for both dogs is two meds. The noun is "shot", "med", or "thing" when mixed. Numbers up to nine are words.

| Situation | Headline |
| --- | --- |
| no active items | `Nothing to track yet` |
| any overdue | `One shot is overdue`, `Two meds are overdue`, `Three things are overdue` |
| one entry due today | `<name> is due today` |
| several due today | `Two things are due today` (same noun rule) |
| any with no date | `One shot needs a due date`, `Two things need due dates` |
| something due soon | `<name> is due in 4 days`, `<name> is due tomorrow` |
| otherwise | `Everyone is up to date` |

- [ ] **Step 1: Write the failing tests**

- `test_ring`: true for `due_soon` and `current` when given; false for `overdue`, `date_needed`, and every status when never given.
- `test_headline`: every row above, including the mixed noun, "Ten" as `10`, and overdue winning over all others.
- `test_group`: the same chew for two dogs is one entry; different due dates, different repeats, two for the same dog, and shots are not.
- `test_today_empty`: no dogs gives empty lists, `next_later: null` and `Nothing to track yet`.
- `test_today_lists`: one item in each status lands in the right list and an inactive one in none.
- `test_day_30_and_31`: day 30 is in `upcoming`, day 31 is `next_later`.
- `test_two_events_on_one_day`: the entry uses the earlier due date.
- `test_midnight`: at 23:59:59 in New York an item due that day has `days: 0`; one second later it is in `overdue` with `days: -1` and `today` has moved.
- `test_suggestion_only_for_repeating_meds`.
- `test_no_private_details`: the answer has no clinic, notes, tag number or email.
- `test_sign_in`: 303, `Location: /`, no-store header; 401 without a JWT; a `?next=https://evil.example` changes nothing.

- [ ] **Step 2: Run them and see them fail**

Run: `.venv/bin/pytest tests/test_today_rules.py tests/test_today.py tests/test_sign_in.py -q`

- [ ] **Step 3: Implement, using one `reading` block for the whole answer**

- [ ] **Step 4: Run all tests, then commit**

Commit: `feat: add the today and sign-in endpoints`

---

### Task 3: App shell, look and test harness

**Files:**
- Create: `frontend/src/styles/{tokens,base}.css`, `frontend/src/{types,dates,words,storage,theme}.ts`, `frontend/src/{useLoad.ts,session.tsx}`, `frontend/src/components/{Layout,Message}.tsx`, `frontend/playwright.config.ts`, `frontend/e2e/{server.mjs,helpers.ts,shell.spec.ts}`
- Modify: `frontend/src/{api.ts,App.tsx,main.tsx}`, `frontend/index.html`, `frontend/package.json`, `README.md`, `.gitignore`
- Test: `frontend/src/{api,dates,words,storage}.test.ts`

**Interfaces:**
- `api.ts`: `ApiError` gains `fields: Record<string, string>`, keyed by the last part of each `loc`. `class UnreachableError extends Error` for a `fetch` that throws, with the message `Can't reach the server. Check your connection.` `send<T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T>`.
- `types.ts`: `Dog`, `CareItem`, `CareEvent`, `Visit`, `Weight`, `Today`, `Entry`, `Status`, matching the API's field names.
- `useLoad.ts`: `useLoad<T>(path: string): { data?: T; error?: Error; reload(): Promise<T | undefined> }`. It also reloads when the page becomes visible again, and ignores an answer that a newer request has overtaken.
- `dates.ts`, all taking `YYYY-MM-DD` strings: `shortDay` (`Jan 1`), `longDay` (`Jan 1, 2027`), `fullDay` (`Friday, January 1`), `age(birthDate, isEstimate, today)`.
- `words.ts`: `inDays(days)` (`today`, `tomorrow`, `in 4 days`, `Overdue by 1 day`), `statusText(item, today)`, `repeatText(every, unit)` (`Every month`, `Every 3 months`), `who(email)` (the part before `@`).
- `storage.ts`: `lastClinic`, `returnTo` and `draft`, each with `get`, `set` and `clear`. Storage that is full or blocked never breaks the app.
- `theme.ts`: `theme.get(): 'auto' | 'light' | 'dark'`, `theme.set(choice)`, applied as `data-theme` on `<html>` before the first render.
- `session.tsx`: `SessionProvider`, and `useSession(): { check(error: unknown): boolean }`, which is true and opens the notice when the error is a `SessionExpiredError`.
- `Message.tsx`: `MessageProvider`, and `useMessage(): { show(text: string, action?: { label: string; run(): void }): void; clear(): void }`.
- `e2e/helpers.ts`: `reset(request)` deletes every record in an order the API allows; `addDog`, `addItem`, `addEvent`; `today(request)`; `shift(day, days)`; `expectAccessible(page)`, which runs axe for WCAG 2.2 AA in light, then dark.

**Statuses:** `Overdue 6 days`, `Due today`, `Due in 14 days`, `Until Oct 14, 2029`, `Date needed`, `Not given yet, due Mar 3, 2027`.

**Tokens:** the table in the spec, plus these from the mockups:

| Token | Light | Dark |
| --- | --- | --- |
| Segment track | `#DDE4E1` | `#131C1A` |
| Input border | `#7C8A86` | `#7C8A86` |
| Tab bar line | `#DCE2DF` | `#2A3735` |
| Chart fill | `#D5EBE7` | `#123A35` |
| Text on overdue accent | `#FFFFFF` | `#2B0A05` |
| Enzo | `#D9B5A2` | `#D9B5A2` |

- [ ] **Step 1: Add the packages and the harness**

Raise `engines.node` and the README to 22.22, which react-router 8 needs. Scripts: `"e2e": "npm run build && playwright test"`. `e2e/server.mjs` makes a temporary folder, runs `migrate` and `serve` from inside it so no real `.env` or data is used, with `AUTH_MODE=dev`, `PORT=8020`, `DATA_DIR` in that folder and `APP_ORIGIN=http://localhost:8020`, and deletes it on exit. Playwright uses one worker, Chromium, a 390 by 844 screen, and never reuses a running server. Ignore `test-results/` and `playwright-report/`.

- [ ] **Step 2: Write the failing unit tests**

- `fields` from a 422 with two errors; a string `detail` still becomes the message; a thrown `TypeError` becomes `UnreachableError`.
- Dates under `TZ=Pacific/Auckland`, `UTC` and `America/Los_Angeles`: `shortDay('2027-01-01')` is `Jan 1` in each.
- `age`: `Under a month old`, `7 months old`, `1 year old`, `1.5 years old` (halves, rounded down), `About 1.5 years old` for an estimate, and `''` with no birth date.
- `inDays` for -6, -1, 0, 1 and 4; every status text; `repeatText`.
- `storage` with a `localStorage` whose methods throw.

- [ ] **Step 3: Write the failing browser tests**

- The tab bar has Today, Add a record and Dogs, marks the current one with `aria-current`, and has no Labs or Proof.
- A request to any host other than `localhost` fails the test. Figtree is loaded.
- The page follows the system theme, and a saved choice overrides it after a reload.
- With `/api/**` answering 401, a notice says `Your session has expired`, with a `Sign in again` button that goes to `/api/sign-in`. Focus moves to the notice.
- With the network cut, the screen shows the unreachable message and a working `Try again`.
- `expectAccessible` passes on the empty shell.

- [ ] **Step 4: Run them and see them fail**

Run: `npm test`, then `npm run e2e`. Expected: failures on the missing parts. If the browser can't launch, stop and ask for the command under "Before you start".

- [ ] **Step 5: Implement**

Colors appear only in `tokens.css`. Messages use a live region that is always in the page and stay until dismissed, replaced or the screen changes: no timers. Each screen sets `document.title` and moves focus to its `<h1>` on navigation. Under Reduce Motion there are no transitions.

- [ ] **Step 6: Run everything, then commit**

Commit: `feat: add the app shell, themes and browser tests`

---

### Task 4: Setup and Settings

**Files:**
- Create: `frontend/src/components/{Field,ConfirmDialog,DogFace}.tsx`, `frontend/src/forms/{DogForm,ItemForm}.tsx`, `frontend/src/screens/{Setup,Settings}.tsx`
- Modify: `frontend/src/App.tsx`
- Test: `frontend/e2e/settings.spec.ts`

**Interfaces:**
- `Field`: `{ label, name, error?, hint?, children }`. It links the label, hint and error to the control and sets `aria-invalid`.
- `DogForm`: `{ dog?: Dog; onSaved(dog: Dog): void }`. `ItemForm`: `{ dogId: number; item?: CareItem; kind?: 'shot' | 'med'; short?: boolean; onSaved(item: CareItem): void }`. `short` asks only for what the Add screen needs: name, rabies for a shot, repeat for a med.
- `ConfirmDialog`: `{ title, text, confirmLabel, onConfirm, onCancel }`, on the native `<dialog>`.
- `DogFace`: `{ name: string; size: number }`, decorative. Both drawings come from the mockups, with their dark colors.
- Routes: `/setup`, `/settings`, `/settings/dogs/:id`, `/settings/items/:id`.

**Behavior**
- With no dogs, every screen leads to `/setup`: add a dog, add its shots and meds with first due dates, then `Add another dog` or `Done`. Leaving halfway loses nothing already saved, and Settings offers the same forms.
- `Next due` in `ItemForm` shows only while the item has no events. After that it reads `The due date comes from the latest record`, with a link to it.
- An item with records can't be deleted. The form offers `Stop tracking` (`active: false`) instead, and inactive items sit in their own list with `Track again`.
- Theme is a radio group: `Same as phone`, `Light`, `Dark`.

- [ ] **Step 1: Write the failing browser tests**

- First run: from an empty database, add a dog, a rabies shot with a due date and a monthly med, press Done and land on Today showing both.
- A blank dog name shows `Fill this in` on that field, focus moves there, and everything else typed is kept.
- Editing an item's name keeps its other fields, including one changed through the API after the list was loaded.
- An item with an event has no editable due date and no Delete. `Stop tracking` moves it to the inactive list, and `Track again` brings it back.
- Deleting a never-given item asks first. Escape cancels and returns focus to the button.
- Choosing Dark applies at once and survives a reload.
- `expectAccessible` on each route, with an error showing on one.

- [ ] **Step 2: Run them and see them fail**, with `npm run e2e -- settings`

- [ ] **Step 3: Implement**

A form that is saving disables its button and ignores a second tap. An error clears when its field changes.

- [ ] **Step 4: Run everything, then commit**

Commit: `feat: add setup and settings`

---

### Task 5: Today

**Files:**
- Create: `frontend/src/components/{Ring,StatusMark}.tsx`, `frontend/src/screens/Today.tsx`, `frontend/src/markGiven.ts`
- Test: `frontend/src/markGiven.test.ts`, `frontend/e2e/today.spec.ts`

**Interfaces:**
- `StatusMark`: `{ status: Status; size?: number }`: triangle, clock, check, question mark and empty circle, always beside words.
- `Ring`: `{ ok: number; total: number; children }`, labeled `Takumi, 3 of 4 shots current` or `No shots yet`.
- `markGiven(entry: Entry): Promise<{ result: 'logged' | 'changed' | 'partial' | 'failed'; events: CareEvent[]; failed: string[]; error?: Error }>`

**`markGiven`, in order**
1. Fetch `/today` again. If no entry has the same items, name and due date, return `changed` and log nothing.
2. Post one event per item: `given_on` is the fresh `today`, and `next_due_as_printed` is the fresh `suggested_next_due`.
3. All saved: `logged`. Some: `partial`, with the names that failed. None: `failed`.

The screen then reloads and shows one of these, with `Undo` when anything was saved:

| Result | Message |
| --- | --- |
| logged | `Heartworm chew logged for both dogs. Next due Jan 28.` |
| changed | `This has already been updated. Nothing was logged.` |
| partial | `Saved for Takumi, but not for Enzo. Try again for Enzo.` |
| failed | `Couldn't confirm it saved. Check the list before trying again.` |

`Undo` deletes exactly the events that were just saved, with no confirmation.

**Layout:** as in `Main`, without the labs card. Overdue entries are red cards, then `Needs a due date`, then `Coming up`. With nothing overdue, missing or upcoming, a card with a check mark reads `Nothing due in the next 30 days`, followed by `Next: <name> for <dog>, <date>` when there is one. A gear button beside the date opens Settings. Rings link to the dog.

- [ ] **Step 1: Write the failing unit tests for `markGiven`**

Stub `fetch`: all four results; the second dog's post failing keeps the first event in `events`; an entry whose due date moved posts nothing; a failed re-fetch posts nothing and returns `failed`; `suggested_next_due` is sent exactly as the server gave it.

- [ ] **Step 2: Write the failing browser tests**

- One overdue shot: the headline, `Overdue by 6 days`, and `Log it` opening Add with that dog and shot chosen.
- One med for both dogs: a single row reading `Both dogs, in 4 days`. One tap logs one event each, and Undo restores the row and both due dates.
- A double tap logs one event per dog.
- The other person logs the med through the API while the page is open: tapping logs nothing and says so.
- One dog's post is made to fail: the message names that dog, and the row now shows only them.
- A med with no repeat, and every shot, offers `Log it` and not `Mark given`.
- The all-clear state, with and without a next item. A shot with no date under `Needs a due date`.
- A dog with no shots reads `No shots yet`.
- `expectAccessible` with every kind of row showing, and on the all-clear state.

- [ ] **Step 3: Run them and see them fail**, with `npm test` and `npm run e2e -- today`

- [ ] **Step 4: Implement, run everything, then commit**

Commit: `feat: add the Today screen`

---

### Task 6: Add a record

**Files:**
- Create: `frontend/src/components/DogPicker.tsx`, `frontend/src/forms/{EventForm,VisitForm,WeightForm}.tsx`, `frontend/src/forms/useDraft.ts`, `frontend/src/screens/Add.tsx`
- Test: `frontend/e2e/add.spec.ts`

**Interfaces:**
- `EventForm`: `{ item: CareItem; event?: CareEvent; today: string; onSaved(event: CareEvent): void }`
- `VisitForm`: `{ dogId, visit?, today, onSaved }`. `WeightForm`: `{ dogId, weight?, today, onSaved }`.
- `useDraft<T>(key: string, initial: T): [T, (next: T) => void, { restored: boolean; clear(): void }]`
- Route: `/add?type=shot|med|visit|weight&dog=<id>&item=<id>`, all optional.

**Fields**

| Tab | Always shown | Under `More details` |
| --- | --- | --- |
| Shot | Vaccine, Date given, Next due, Clinic; Tag number for a rabies shot | Product, Lot number, How long it lasts, Notes |
| Med | Medicine, Date given, Next due | Product, Notes |
| Visit | Date, Clinic, Reason, Notes | |
| Weight | Weight (lb), Date | |

**Behavior**
- Dates start as the server's `today`, never the phone's.
- The vaccine and medicine lists hold the dog's active items, then `Add a new one…`. That opens the short `ItemForm`. Saving it adds the item, selects it and says so, before any event is saved.
- A shot's `Next due` starts empty, with the mockup's hint: `Copy the due date from the paperwork. If none is printed, leave it blank and ask the vet.`
- A repeating med's `Next due` is filled from the suggestion endpoint, with the hint `Suggested: every month. Change it if you need to.` It updates with the medicine or date until the person edits it. If the suggestion fails, the field stays empty and says to enter the date. Saving a repeating med with no date asks once: `Save without a next due date?`
- If the item already has a record on the chosen day, a notice reads `Already logged for Dec 28 by <who>. Saving adds a second record.` Saving is still allowed.
- The clinic starts as the last one saved on this phone.
- After saving, go to the dog's profile with `Bordetella saved for Takumi`.
- **Drafts:** a form stores what is typed as it changes. `Sign in again` also stores the page in `returnTo`. On the next start the app goes there, restores the form, says `We kept what you typed`, and clears `returnTo`. Opening a form any other way starts it fresh.

- [ ] **Step 1: Write the failing browser tests**

- A shot from Today's Add button to saved in at most 6 taps plus typing, checked through the API.
- A shot saved with no due date shows `Date needed` on the profile, and nothing was suggested.
- A monthly med given on the last day of a 31-day month in the past year suggests the last day of the next month. Editing the suggestion, then changing the date given, keeps the edit.
- The suggestion request failing leaves the field empty, and saving asks first.
- Adding a new vaccine in place, then saving, creates one item and one event. If saving the event fails, a retry doesn't create the item again.
- Two records on one day: the notice names who logged the first, and both are saved.
- A visit and a weight are saved. A weight of 0 shows `Must be more than 0` on the field.
- The clinic is remembered for the next record.
- Switching dog clears the chosen item. Switching tab keeps the dog and date.
- Expired session: fill the form, answer the save with 401, press `Sign in again`, land back on the filled form, save, and exactly one event exists. Opening Add afterwards is empty.
- `expectAccessible` on each tab, with errors showing on one. No Lab tab and no attach button.

- [ ] **Step 2: Run them and see them fail**, with `npm run e2e -- add`

- [ ] **Step 3: Implement, run everything, then commit**

The four tabs are buttons with `aria-pressed`, as in the mockup. Weight uses `inputmode="decimal"`.
Commit: `feat: add the Add a record screen`

---

### Task 7: Dog profile, history and corrections

**Files:**
- Create: `frontend/src/screens/{Dog,Edit}.tsx`, `frontend/src/components/WeightChart.tsx`, `frontend/src/weights.ts`
- Test: `frontend/src/weights.test.ts`, `frontend/e2e/dog.spec.ts`

**Interfaces:**
- `weights.ts`: `summary(name: string, weights: Weight[]): string`, `change(weights: Weight[]): string`, `scale(weights: Weight[]): { ticks: number[]; points: { x: number; y: number }[] }` with `x` and `y` from 0 to 1, spaced by date
- `WeightChart`: `{ name: string; weights: Weight[] }`
- Routes: `/dogs` (goes to the first dog), `/dogs/:id`, `/events/:id`, `/visits/:id`, `/weights/:id`

**Profile, top to bottom**
1. Header in the dog's color, black in dark mode: face, name, breed, sex and age, `Add record`, and a switch between dogs when there is more than one.
2. Weight: the latest, the change (`Up 0.4 lb since Nov 28`, `Same as Nov 28`), the chart, and `All weights`, a list of the same values, each opening its edit screen. One weight shows no line. None shows `No weights yet`.
3. Shots, then Meds: active items with their status and icon. A med also shows its repeat.
4. History: every event and visit, newest first, grouped by day, each with who added it (`Added by mitch`; visits don't record this). Two events for one item on one day are two rows. Each row opens its edit screen.

**Edit screens:** the Add form with the record's values, fetched when the screen opens. `Delete` asks first: `Delete this record?`, naming what and when, and for events `The due date will be worked out again from the records that are left.`

- [ ] **Step 1: Write the failing unit tests**

`summary` and `change` for zero, one, two equal, rising and falling weights, and two on one day. `scale` with one point, equal values, and uneven dates: a gap twice as long is twice as wide.

- [ ] **Step 2: Write the failing browser tests**

- Every status appears with its words. An item never given and due in 60 days reads `Not given yet, due <date>`.
- Two events for one item on one day are both in History with who added each. Deleting one, after confirming, leaves the other and moves the due date to it.
- Editing an event's due date updates the status, and the fields that weren't touched keep their values.
- A change made through the API after the profile loaded shows in the edit form, and isn't overwritten.
- Cancel in the delete dialog deletes nothing. Opening a deleted record shows `That record no longer exists` and a way back.
- The chart has an accessible summary, and `All weights` lists every value.
- `expectAccessible` for both dogs, a dog with no records, and an edit screen.

- [ ] **Step 3: Run them and see them fail**, with `npm test` and `npm run e2e -- dog`

- [ ] **Step 4: Implement, run everything, then commit**

The chart is plain SVG sized as in the mockup. The API has no `created_by` for visits, so don't show a guess.
Commit: `feat: add the dog profile and record editing`

---

### Task 8: Whole-app checks

**Files:**
- Create: `frontend/e2e/everywhere.spec.ts`
- Modify: whatever the checks turn up, `README.md`

- [ ] **Step 1: Write the tests, run them and fix what fails**

For every route, with a 100-character dog name, item name and clinic:

- At 320px wide, and at 390px with the root font at 200%, nothing scrolls sideways and no text is cut off.
- Every link, button and field is at least 44px in both directions, except links inside a sentence.
- Tab reaches every control in reading order, with a visible outline.
- At 1280px the content is at most 480px wide and centered.
- No text is smaller than 13px.
- With Reduce Motion on, no element has a transition or animation longer than 0s.

- [ ] **Step 2: Compare with the mockups**

Save screenshots of Today, the profile and Add in both themes to `frontend/test-results/`, then compare them with the mockups' sizes, spacing and colors. List every difference that isn't covered by "Decisions made in this plan", and fix it or explain it.

- [ ] **Step 3: Update the README**

Add `npm run e2e` and the one-time `install-deps` command. Explain viewing the app through an HTTPS tunnel: keep the tunnel private because dev mode has no sign-in, and set `APP_ORIGIN` to the tunnel's address if saving is refused with `Request came from another site`.

- [ ] **Step 4: Run everything, then commit**

Commit: `test: check every screen for size, text and layout`

- [ ] **Step 5: Hand check, by the person who owns the app, on a phone**

With made-up records only: finish setup, add a shot in under a minute, mark a med given and undo it, and look at each screen in light and dark.

---

## Step 3 is done when

- [ ] All backend, unit and browser tests pass from a clean clone.
- [ ] A shot can be added on a phone in under a minute. Its PDF comes in step 4.
- [ ] An expired session shows "Sign in again" and keeps the form.
- [ ] A shot with no printed due date shows "Date needed", not a guess.
- [ ] Two events on one day are both visible, with who added each.
- [ ] Automated accessibility checks pass on every screen in both themes.
- [ ] Stop here for review before step 4.
