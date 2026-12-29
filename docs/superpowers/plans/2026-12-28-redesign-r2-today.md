# Redesign R2: Today Implementation Plan

> **For agentic workers:** Implement this plan task by task, in order. Steps use checkbox (`- [ ]`) syntax for tracking. Read `docs/superpowers/step-r1-handover.md` and `docs/design/STYLE_GUIDE.md` first.

**Status:** approved by the owner on 2026-12-28.

**Goal:** Today opens with one sentence that says what matters most, then what is due in the next 30 days, then the dogs. Everything the screen does now still works.

**Architecture:** `today.py` writes the sentences and `GET /today` gains a few fields. `Today.tsx` gets new markup, but its saving, Undo and double-tap code isn't touched. Two small components are new, and `Ring` goes.

**Sources:** `docs/design/STYLE_GUIDE.md` for look, `SPEC.md` for data, rules, security and wording

**Drawings:** `NewToday`, `NewTodayCalm` and their dark versions in `mockups/redesign/`

**Before the first change,** after R1: 730 backend, 203 unit and 321 browser tests pass.

## Decided by the owner

1. **A vaccine with no record says `no record yet`,** as in `Enzo, no record yet, in 21 days`. The drawings say "first one", but an older dose may simply never have been entered.
2. **A missing due date keeps the headline** `One vaccine needs a due date` when nothing is late or due today. `Nothing due until Friday` shows only once every item has a date.
3. **No before and after screenshots,** as in R1. One look at the finished screen is enough.

## What the drawings show that the app can't do yet, or that conflicts

| Drawing or guide | Today | In this plan |
| --- | --- | --- |
| Part of the headline is red | The server sends one string | It also sends the words to color. See Task 1. |
| One segment per vaccine, by status | The server sends two counts | It also sends each vaccine's status |
| `Then it's heartworm day for both dogs.` | Names are typed by the user, so this doesn't work for every name | `Then it's Heartworm chew for both dogs.` Two things are both named. Three or more are counted: `Then three things are due.` |
| One late med that both dogs share | It counts as `Two meds are overdue`, though it is one row with one button | It is one thing: `Both dogs' Heartworm chew is 2 days late`, with one `Mark given`. All headlines count rows, not dogs. |
| The main button for a late med that doesn't repeat | Not in the guide | `Log the med` |
| Something late that was also given today | Not drawn. It happens when the new date is in the past too. | No main button. It is a row under the headline with `Given today`, `Undo or change` and its `Log it` or `Log it for…` links, as now. |
| Due today | Not drawn | Headline `Takumi's Rabies is due today`, not red, or `Two things are due today`. The rows are in the list, and a vaccine due today has a `Log it` button. |
| Nothing due within 30 days | A card with a check: `Nothing due in the next 30 days` | The headline says it: `Nothing due until March 3`, then `Then it's Rabies for Takumi.` No ruler, list or card. |
| Nothing tracked at all | `Nothing to track yet` and the all-clear card | The headline alone, then the dogs |
| `Coming up`, `1 of 2 vaccines current` | | `Next 30 days`, `1 of 2 current`, `All 4 current`, as drawn. `No vaccines yet` stays. |
| A vaccine that isn't due yet has no button | It has `Log it` | The whole row opens the form with the dog and vaccine chosen. The same goes for a med that doesn't repeat, except when several dogs share it: then each dog keeps its own link. |
| `Log the vaccine` is 54px high | | 56px, the guide's size |
| `Discard` is an × | A button with the word | An × that screen readers still call `Discard` |
| Dates have no year, though January is next year | The guide leaves out the year only within the current year | As drawn for the next 30 days. A headline date further off has its year if it isn't this year. |

## Global Constraints

- All paths are relative to the repo root. Run frontend commands from `frontend/` and backend commands from `backend/`.
- "Restyle, don't rewrite." `give`, `undo`, the `saving` store, `markGiven.ts` and the draft code keep their behavior.
- "**Never calculate a vaccine's next due date.**" The headline, ruler and list only repeat stored dates.
- "Use the tokens. No new hex values, libraries, fonts or third-party requests." The new tokens below are the guide's own.
- "Never loosen a size, contrast or accessibility check."
- "Fake health data only. Don't copy the drawings' data into the app or its tests."
- Both themes, at 390px and 320px wide, at 200% text, and with the long names.
- Work directly on `main`. All backend, unit and browser tests pass before every commit.

## Decisions made in this plan

- **`headline` stays a string.** New fields are added beside it, so a phone that still has the old version open keeps working after an update.
- **What is most urgent keeps its order:** late, due today, no date, then what is next.
- **`Everyone is up to date` and `Nothing is due soon` go.** Once nothing is late or undated, there is always a next date to name. The tiles show who is up to date.
- **Faces:** beside the headline when it names one dog's late item. Above it, for up to two dogs, when nothing is late, due today or undated. Otherwise none. They are decoration, so they shrink and then drop out before the text gets tight.
- **The ruler has one dot per dog and day,** also if a dog has two things due that day. The list has the detail.
- **Color is never the only sign.** The red headline has `Overdue` with its mark above it. Each segment row is hidden from screen readers, because the count beside it says the same.
- **Several late items** keep their words, `Overdue by 6 days`, and their mark.
- **New tokens:** `--track`, `--takumi-line` and `--enzo-line`. **Removed:** `--overdue-card`, and `--overdue-text` if nothing else uses it.

**Not in this stage:** the dog profile and its `Overdue 6 days` (R3), the forms that Today opens (R4), Proof (R6) and Settings (R7).

## Review Focus

1. A double tap on the new main `Mark given` logs one dose per dog, and nothing on a row that moves up into its place (Task 2).
2. After saving from the main button, focus goes to the headline, and Undo works though the button is gone (Task 2).
3. The headline is never false: with missing dates, with a shared med, and just after midnight (Task 1).
4. A 100-character vaccine name at 38px, 320px wide and 200% text (Task 2).
5. No action is lost: compare each kind of row with the table above (Tasks 2 and 3).

## Tests that change, because the design does

| Test | Now checks | Will check |
| --- | --- | --- |
| `test_today_rules.py`, the headline table | The old sentences, and shared meds counted per dog | The new sentences, counted per row |
| `test_today.py`, headlines | `One vaccine is overdue` and the like | The new sentences |
| `test_today.py`, "up to date needs every vaccine on record" | The two sentences that go | That the tiles' statuses show a missing record, and the headline names the next date |
| `today.spec.ts`, the headline, a late vaccine and the dogs | Old headline, `Overdue by 6 days`, ring names | New headline, `Log the vaccine`, tile names |
| `today.spec.ts`, "logged on the Add screen" and the other uses of `Log it` | A `Log it` link on every vaccine | The row itself is the link, to the same address |
| `today.spec.ts`, the all-clear tests | The card's words | The headline and the line under it |
| `everywhere.spec.ts`, "every kind of row" | 2 `Mark given`, 4 `Log it`, 2 `Finished?` | New counts, set by the table above. The size checks stay. |
| `add`, `settings` and `sometimes.spec.ts` | `Coming up`, `Log it` and a ring's name, on the way to something else | The new names |

The tests for saving, Undo, double taps, lost answers and signing in again keep what they check. Only how they find a row or button may change. Any other test that fails is treated as a bug in the change.

---

### Task 1: The server's answer

**Files:**
- Modify: `backend/src/pet_health/today.py`, `backend/src/pet_health/api/today.py`, `frontend/src/types.ts`
- Test: `backend/tests/{test_today_rules,test_today}.py`

**New in `GET /today`**

| Field | Holds |
| --- | --- |
| `headline_late` | The words at the end of `headline` to color, such as `6 days late`. Null unless exactly one row is late. |
| `headline_next` | The line under it, such as `Then it's Rabies for Takumi.` Null unless the headline is `Nothing due until…`. |
| `dogs[].vaccines` | The status of each active vaccine, `current`, `overdue` or `missing`, in that order. `current` follows the same rule as `shots_ok`, so the segments always match the count. |

**Headlines**

| When | Headline |
| --- | --- |
| Nothing tracked | `Nothing to track yet` |
| One row late | `Takumi's Rabies is 6 days late`, `1 day late`. Shared: `Both dogs'`, `All 3 dogs'` or `Takumi and Bo's`. |
| Several late | `Two vaccines are overdue`, or `things` if mixed |
| One row due today, or several | `Takumi's Rabies is due today`, `Two things are due today` |
| No date | `One vaccine needs a due date`, `Two meds need due dates` |
| Otherwise | `Nothing due until tomorrow`, `Friday` up to 6 days ahead, then `January 11` |

- [ ] **Step 1: Change the headline tests and add new ones. See them fail.** 1, 6 and 7 days ahead, 30 and 31 days, into the next year, a shared med, one to three things on the next date, and a vaccine with a date but no record.
- [ ] **Step 2: Implement**
- [ ] **Step 3: Keep the app working until Task 2:** it ignores the new fields. Update the browser tests that read a headline.
- [ ] **Step 4: Run all tests, then commit:** `feat: say in one sentence what is due`

---

### Task 2: Headline, main button and unfinished record

**Files:**
- Modify: `frontend/src/screens/Today.tsx`, `frontend/src/styles/{tokens,base}.css`
- Test: `frontend/e2e/{today,sometimes}.spec.ts`

- The headline is 38px, still the page's `h1`, and still gets focus after saving. Long names wrap and break. They are never cut off.
- One late row: `Overdue` with its mark, the headline, the face, then the main button. The row isn't repeated below.
- Main `Mark given` calls the same `give`. It keeps `aria-disabled` while saving or offline, `Saving…`, and a hidden name such as `Mark given Heartworm chew for both dogs`.
- `Log the vaccine` and `Log the med` open the form with the dog and item chosen. If several dogs share a med that doesn't repeat, each dog gets its own second-style button.
- Several late rows: each has its own second-style button, and there is no main button.
- The unfinished record is a slim row under the headline, with `Continue` and the ×. At large text it wraps.
- [ ] **Step 1: Write the failing tests:** the main button for a vaccine, a repeating med and another med. A double tap on it, focus after it, and offline. Two late rows have no main button.
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: lead Today with what matters most`

---

### Task 3: Ruler and list

**Files:**
- Create: `frontend/src/components/Ruler.tsx`
- Modify: `frontend/src/screens/Today.tsx`, `frontend/src/styles/{tokens,base}.css`
- Test: `frontend/e2e/{today,add,settings,sometimes,everywhere}.spec.ts`

- The ruler runs from today to 30 days ahead, the same window as "due soon", with `Today` and the last date under it. It is one image to a screen reader, named with its dates.
- Dots are in the dog's color, and `--muted` for any other dog. Same-day dots sit side by side, and stay inside the ruler at both ends.
- Rows are at least 64px, on the page background with lines between: the date, the name, `Both dogs, in 4 days`, then `Mark given` or the dog's face. A row that opens a form is one link.
- `Needs a due date` comes before `Next 30 days`, as now, in the same rows. `Add due date`, `Given today`, `Undo or change` and `Finished?` all stay.
- At large text, the date and the button move onto their own lines.
- [ ] **Step 1: Write the failing tests:** the ruler's name and number of dots, two dogs on one day, a due date today and on day 30, and no ruler when nothing is due. A vaccine's row opens its form.
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: show the next 30 days on a ruler`

---

### Task 4: Dog tiles

**Files:**
- Create: `frontend/src/components/VaccineBar.tsx`
- Delete: `frontend/src/components/Ring.tsx`
- Modify: `frontend/src/screens/Today.tsx`, `frontend/src/styles/{tokens,base}.css`
- Test: `frontend/e2e/{today,settings}.spec.ts`

- Tiles come last: a 40px face, the name, the count and the segments. The whole tile opens the dog, as now.
- Above 8 vaccines there is one bar, split into teal, red and gray by how many there are of each.
- Two tiles share a row. More dogs wrap onto the next, and with large text each tile gets its own row.
- [ ] **Step 1: Write the failing tests:** the segments for current, overdue, no record and no date, then 8 and 9 vaccines, and a dog with none
- [ ] **Step 2: Implement, then remove the ring, the red card and the tokens nothing uses**
- [ ] **Step 3: Run all tests, then commit:** `feat: show each dog's vaccines as a tile`

---

### Task 5: Look at it, and hand over

- [ ] **Step 1: Look once at the finished Today** at 390px in both themes, and at 320px with 200% text. Fix what is wrong.
- [ ] **Step 2: Update the style guide** with what wasn't drawn, and the wording in `SPEC.md`: the ring becomes the tile, with the same counting rule
- [ ] **Step 3: Write `docs/superpowers/step-r2-handover.md`:** what changed, what differs from this plan, what is left
- [ ] **Step 4: Run all tests, then commit:** `docs: hand over the new Today`
- [ ] **Step 5: Stop for the owner's check on an iPhone,** in both themes
  - The headline, its red part and the face look right, also at the largest text size.
  - `Mark given` as the main button: one tap logs it, and `Undo` takes it back.
  - A vaccine's row opens its form with the dog and vaccine chosen.
  - The unfinished record comes back after closing the app halfway through a form, and × discards it.
  - The end of the page is clear of the tab bar.
