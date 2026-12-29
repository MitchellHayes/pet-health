# Redesign R3: Dog Profile Implementation Plan

> **For agentic workers:** Implement this plan task by task, in order. Steps use checkbox (`- [ ]`) syntax for tracking. Read `docs/superpowers/step-r2-handover.md` and `docs/design/STYLE_GUIDE.md` first.

**Status:** approved by the owner on 2026-12-28.

**Goal:** A dog's page shows at a glance how long each vaccine still counts, then weight, meds, history by day and other paperwork. Everything the page does now still works.

**Architecture:** Nearly all of it is in `Dog.tsx`, which is split up by section. The server and the API don't change: the page already loads everything it needs.

**Sources:** `docs/design/STYLE_GUIDE.md` for look, `SPEC.md` for data, rules, security and wording

**Drawings:** `NewDog`, `NewEnzo` and their dark versions in `mockups/redesign/`

**Before the first change,** after R2: 747 backend, 203 unit and 327 browser tests pass.

## Decided by the owner

**A med on the dog's page gets `Mark given`, for this dog only.** It is drawn, though the stage's description doesn't name it.

On Today, one tap logs a shared med for both dogs. Here it would log it only for the dog on the page. The button would show for the same meds as on Today: those that repeat and are late, due within 30 days, or without a date. A med given today says `Given today`, and its record is in History.

This needs a change close to saving: the code behind `Mark given` and `Undo` moves out of `Today.tsx` so that both screens share it, and it learns to log one dog of a shared med.

## What the drawings show that the app can't do yet, or that conflicts

| Drawing or guide | Today, or in the spec | In this plan |
| --- | --- | --- |
| `Expired Dec 22` for a late vaccine | `Overdue 6 days` | As drawn, but only if it was ever given. One that never was says `No record, was due Dec 22`, because nothing expired. |
| `No record, due Jan 18`, also when it is due soon | `Due in 21 days`, or `No record yet, due…` | As drawn |
| `Added by mitchell` once for a day with a visit | The app doesn't record who added a visit | The line names what it is about: `Elm Street. Vaccines added by mitchell`. On a day without a visit it is as drawn. |
| The visit's title is its reason, `Annual exam` | `Visit`, with the reason under it | As drawn. With no reason, it is `Visit`. |
| A vaccine's row opens the form to log it | Only `Date needed` is a link, to where the date goes | Every row is a link. `Date needed` keeps its own target. |
| No `Add record` button | It opens the form with this dog chosen | `+` in the tab bar does that on a dog's page. Elsewhere `+` is unchanged. |
| No way back to Today at the top | A back arrow | It goes. The `Today` tab is always there. |
| No link to Vaccine proof | A card, `Vaccine proof`, `Opens offline` | Kept, as a row under the vaccines |
| The weight line is a smooth curve | Straight lines | A curve that never goes above or below the weights it joins, so it doesn't show a weight the dog never had |
| `Paperwork from Oct 14`, one icon for the day | A `Paperwork` button on each record | One icon if every record of the day has the same file. Otherwise one on each row, still called `Paperwork for Rabies`. |
| Other paperwork has no `View` button | `View` and `Delete` | The row itself opens the file. `Delete` is an icon with the file's name for screen readers. |
| One other dog's name beside the title | Any number of dogs | All names wrap onto more lines. With one dog there is only the title. |
| Every section has data | | `No vaccines yet`, `No meds yet` and `Nothing logged yet` stay. With no weights there is an `Add weight` button, as drawn for Enzo. |

## Global Constraints

- All paths are relative to the repo root. Run frontend commands from `frontend/` and backend commands from `backend/`.
- "Restyle, don't rewrite." Deleting a file, reloading and the "all or nothing" loading keep their behavior.
- "**Never calculate a vaccine's next due date.**" A bar is drawn only from a stored date given and a stored due date. If one is missing, so is the bar.
- "Use the tokens. No new hex values, libraries, fonts or third-party requests."
- "Never loosen a size, contrast or accessibility check."
- "Fake health data only. Don't copy the drawings' data into the app or its tests."
- Both themes, at 390px and 320px wide, at 200% text, and with the long names.
- No before and after screenshots. One look at the finished screen is enough.
- Work directly on `main`. All backend, unit and browser tests pass before every commit.

## Decisions made in this plan

- **Order:** vaccines, weight, meds, history, other paperwork. Among vaccines, late ones still come first.
- **The count beside `Vaccines`** is the server's, the same as on the dog's tile.
- **The bars' scale** starts a little before the oldest dose or date shown, ends a little after the last one, and always holds today. Under it are the first month, `Today` and the last month. A month too close to `Today` is left out, as in `NewEnzo`.
- **Two doses on one day** make one bar, to the earlier due date, which is the one the status goes by.
- **Dates** leave out the year only within the current year. An `Until` date always has it, as drawn.
- **Clinic and who** are said once if they are the same for all of a day's records. If either differs or is missing from one, it is said on each.
- **Only the first and latest weights are labeled:** the first on the line, the latest in large type above. With more than 12 weights the small dots go, and the line and the last dot stay.
- **`Today.tsx` and Proof don't change their look.** Proof keeps the colored header and its tokens until R6.
- **Tokens:** `--chart-fill` goes, and so does `--on-dog-muted` if Proof doesn't use it.

**Not in this stage:** the forms these rows open (R4), the paperwork viewer (R5) and Proof (R6).

## Review Focus

1. No bar suggests a date that isn't on record: never given, no due date, and stopped items (Task 2).
2. `Mark given` for one dog of a shared med logs nothing for the other, from a stale screen too (Task 4).
3. Two records of one vaccine on one day are both listed, each with its own link (Task 5).
4. Nothing is credited to the wrong person or clinic when a day's records differ (Task 5).
5. 100-character names at 40px, 320px wide and 200% text (Task 1).

## Tests that change, because the design does

| Test | Now checks | Will check |
| --- | --- | --- |
| `words.test.ts`, the status words | `Overdue 6 days` for everything, `No record yet, due…` | The new words, by kind and by whether it was given |
| `dog.spec.ts`, the header | The colored header, `Add record` | The names side by side, `+` with this dog chosen |
| `dog.spec.ts`, statuses, history, two events on one day | The old words, and one list item for each record | The new words, and one block for each day with a link for each record |
| `dog.spec.ts`, the chart | A line only from two weights on | The same, and the labels. The spoken summary stays. |
| `attach.spec.ts` and `settings.spec.ts` | `Paperwork for…`, a vaccine's words, on the way to something else | The new names |
| `proof.spec.ts`, opening proof from the profile | The card | The row. Same name, same address. |

Tests for editing, deleting, lost answers and signing in again keep what they check. Only how they find a row may change. Any other test that fails is treated as a bug in the change.

---

### Task 1: Header and order

**Files:**
- Modify: `frontend/src/screens/Dog.tsx`, `frontend/src/components/Layout.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/{dog,shell}.spec.ts`

- The dog's name is 40px and still the `h1`. The other names are links beside it in `--faint`, `Switch to Enzo` to a screen reader, in the same order on every dog's page. Large text never makes them smaller than 24px, below which `--faint` is too light.
- Under it, one line: `Shiba, female, about 1.5 years old`. The 92px face is on the right, and shrinks or goes as on Today.
- Sections lie on the page background without cards, 38px apart.
- [ ] **Step 1: Write the failing tests:** switching, one dog, three dogs, and `+` from a dog's page and from elsewhere
- [ ] **Step 2: Implement,** and split the sections into `frontend/src/screens/dog/` without changing them
- [ ] **Step 3: Run all tests, then commit:** `feat: open a dog's page with its name`

---

### Task 2: Vaccines with coverage bars

**Files:**
- Create: `frontend/src/coverage.ts` with its tests, `frontend/src/components/CoverageBar.tsx`
- Modify: `frontend/src/words.ts`, the vaccines section, `frontend/src/styles/base.css`
- Test: `frontend/src/{coverage,words}.test.ts`, `frontend/e2e/dog.spec.ts`

| Vaccine | Bar | Words |
| --- | --- | --- |
| Current | Teal, from the day given to the due date | `Until Oct 14, 2029` |
| Due soon | Teal | Clock, `Due in 14 days` |
| Late | Red | Warning mark, `Expired Dec 22` |
| Given, no due date | A dot on the day given | Question mark, `Date needed` |
| Never given, with a date | An empty ring on that date | `No record, due Jan 18`. If late: the warning mark, `No record, was due Dec 22`. |
| Never given, no date | Nothing but the thin line | Question mark, `Date needed` |

- The bars and the months under them are hidden from screen readers. The words say the same.
- With large text the words go under the name.
- [ ] **Step 1: Write the failing tests:** each row of the table, the scale with one vaccine and with doses years apart, due on the day itself, and labels too close to `Today`
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: show how long each vaccine counts`

---

### Task 3: Weight

**Files:**
- Modify: `frontend/src/components/WeightChart.tsx`, `frontend/src/weights.ts`, the weight section, `frontend/src/styles/{tokens,base}.css`
- Test: `frontend/src/weights.test.ts`, `frontend/e2e/dog.spec.ts`

- The latest weight is 44px, with the change since the one before beside it. The line is in the dog's color, or `--muted` for a dog without one, with no fill and no grid.
- `All weights` still opens the list, and each weight opens its form.
- [ ] **Step 1: Write the failing tests:** the curve stays within the weights it joins, one weight, two on one day, 12 and 13 weights, and `Add weight` with this dog chosen
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: draw weight in the dog's color`

---

### Task 4: Meds, with `Mark given`

**Files:**
- Create: `frontend/src/useMarkGiven.ts`, moved out of `Today.tsx`
- Modify: `frontend/src/markGiven.ts`, `frontend/src/screens/Today.tsx`, the meds section
- Test: `frontend/src/markGiven.test.ts`, `frontend/e2e/{dog,today}.spec.ts`

- A row is 64px: the name, then `Every month, next Jan 1`, `Every month, overdue 6 days` or `Date needed`, which stays a link to where the date goes.
- Before saving, it still asks the server again. It logs nothing if this dog's dose was given or its date changed meanwhile.
- One save at a time for the whole app, as now, also between the two screens.
- [ ] **Step 1: Move the code without changing it,** and see every test of Today pass as it is
- [ ] **Step 2: Write the failing tests:** one dog of a shared med, a double tap, a stale screen, a lost answer, offline, `Undo`, and signing in again
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run all tests, then commit:** `feat: mark a med given on the dog's page`

---

### Task 5: History and other paperwork

**Files:**
- Create: `frontend/src/history.ts` with its tests
- Modify: the history and paperwork sections, `frontend/src/styles/base.css`
- Test: `frontend/e2e/{dog,attach,settings,everywhere}.spec.ts`

- One block a day, with the date once on the left, still a heading. Each record is a link at least 44px high. The date goes above the records with large text.
- Records of vaccines and meds no longer tracked stay in the list.
- [ ] **Step 1: Write the failing tests:** the same and different clinics, one record without a clinic, two people, a visit alone and among vaccines, one file for the day, two files, and a file on only one record
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: group history by day`

---

### Task 6: Look at it, and hand over

- [ ] **Step 1: Look once at the finished page** at 390px in both themes, and at 320px with 200% text. Fix what is wrong.
- [ ] **Step 2: Update the style guide** with what wasn't drawn, and remove styles and tokens that nothing uses
- [ ] **Step 3: Write `docs/superpowers/step-r3-handover.md`:** what changed, what differs from this plan, what is left
- [ ] **Step 4: Run all tests, then commit:** `docs: hand over the new dog page`
- [ ] **Step 5: Stop for the owner's check on an iPhone,** in both themes
  - The names switch between dogs, and `+` opens a form with the dog on the page chosen.
  - The bars, the red one and `Today` under them look right, also at the largest text size.
  - `Mark given` logs a shared med for one dog, and `Undo` takes it back.
  - A record, the paperwork icon and a file under other paperwork each open the right thing.
