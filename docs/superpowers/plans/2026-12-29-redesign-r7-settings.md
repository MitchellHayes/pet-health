# Redesign R7: Settings Implementation Plan

> **For agentic workers:** Implement this plan task by task, in order. Steps use checkbox (`- [ ]`) syntax for tracking. Read `docs/superpowers/step-r6-handover.md` and `docs/design/STYLE_GUIDE.md` first.

**Status:** approved by the owner on 2026-12-29.

**Goal:** Settings, its two edit screens and first-run setup get the new look. What they save, and how, stays the same. This is the last stage of the redesign.

**Architecture:** Only the frontend changes: the markup in `Settings.tsx` and `Setup.tsx`, small parts of `DogForm.tsx` and `ItemForm.tsx`, the list of forms in `Layout.tsx`, and styles. Saving, drafts, lost answers, sign-in and the server are not touched.

**Sources:** `docs/design/STYLE_GUIDE.md` for look, `SPEC.md` for data, rules, security and wording

**Drawings:** `NewSettings` and `NewSettingsDark` in `mockups/redesign/`. The edit screens, the open forms and setup aren't drawn. They follow the guide, and `NewEdit` and `NewAdd` where those fit.

**Before the first change:** 747 backend, 257 unit and 366 browser tests pass.

## Decided by the owner

1. **Where `Add a vaccine or med` and `Add a dog` open.** On the Settings screen itself, as today. The form comes under the dog's card, on the page, because the guide allows no card inside a card. A screen of its own for each was turned down, because it changes how drafts, Cancel and focus work.
2. **Setup loses its tab bar,** like every other form. `Add a dog` gets a close button if there is a dog already, because `Add another dog` would otherwise have no way out. With no dogs there is nowhere to go, so there is none. The step for vaccines and meds keeps `Done`, which asks before anything typed is lost. The tab bar left without asking.
3. **`For Takumi` under the title `Edit Rabies`.** It is added. Both dogs have a Rabies, and today the screen doesn't say whose it is. It is the only new text in this stage.

## What the drawings show that conflicts, or leave out

| Drawing or guide | Today, or in the spec | In this plan |
| --- | --- | --- |
| Calendar and Backups | Not built | Left out until step 5, as `PROMPT.md` says. |
| `Every month` for a med | `Med, every month` | As drawn. A med that doesn't repeat still says `Med`. |
| No vaccines or meds that are no longer tracked | `Not tracked`, with `Track again` | It stays, between `Add a dog` and `Theme`. |
| `Add a vaccine or med` as the last row of the card | A button under the list | As drawn. A dog with nothing yet has a card with only that row. |
| `Add a vaccine or med` has the same name for each dog | Screen readers hear `for Takumi` too | That stays. |
| The theme as buttons | Radio buttons that look the same | They stay radio buttons, with the ring from the guide. |
| No loading or error | Both there | Both stay. `Theme` works without the server, also when the rest fails. |
| `Delete` in red text | Red text for `Delete`, a second-style button for `Stop tracking` | Both are text buttons under `Save`. `Stop tracking` is teal, because it can be taken back and deletes nothing. |
| One filled button a screen | Two if both forms on Settings are open | It stays possible. Closing one for the other would lose what was typed. |

## Global Constraints

- All paths are relative to the repo root. Run frontend commands from `frontend/` and backend commands from `backend/`.
- "Restyle, don't rewrite. Keep the saving, undo, draft, sign-in and offline behavior exactly as it is unless the stage says to change it."
- "Everything the app can do today must still be possible."
- "**Never calculate a vaccine's next due date.**" The hints under the dates keep their words.
- "Use the tokens. No new hex values, libraries, fonts or third-party requests." This stage needs no new token.
- "Never loosen a size, contrast or accessibility check."
- "Fake health data only. Don't copy the drawings' data into the app or its tests."
- At 390px and 320px wide, at 200% text, and with the long names. In both themes.
- All backend, unit and browser tests pass before every commit. Run the three suites at the same time. The browser tests can't be split into two runs, because both would use the same ports.

## Decisions made in this plan

**Settings**

- Back button to Today, then `Settings` in 24px. The tab bar stays, as drawn, with no tab chosen.
- Each dog: a 44px face, the name in 20px and `Edit` as a teal text link, on the page. Below it is one card.
- A row is at least 52px: the name, `Vaccine` or how often it repeats, and a chevron. What it is goes under the name where both don't fit. The whole row is the link, so names lose their underline.
- An open form takes the place of the last row. The card then ends after the list, and the form has its own kind picker, rows, main button and `Cancel` below it. With nothing in the list there is no card above the form.
- `Not tracked` is a heading on the page and a card of rows, each with `For Takumi` and a second-style `Track again`.
- Sections are 32px apart, as drawn.

**Edit screens.** They get the header, bottom save button and missing tab bar that `Edit a record` has. Messages move to the top there, as on the other forms. Back and saving lead to Settings, as today. `The due date comes from the latest record` becomes a hint under the rows.

**Setup**

- `Add a dog`: the title in 28px, the form, and the save button at the bottom of the screen.
- `Vaccines and meds for Takumi`: the title with the dog's face beside it, and the face goes first when space is short. Then `Added so far` as a card of rows with the due date on the right, the form, and `Add another dog` and `Done` in the second style.

## Review Focus

1. A half-typed form still comes back after signing in, on all four screens, now that the markup around it is different (Tasks 1 to 3).
2. No screen without a tab bar is a dead end, also after an error or for something that is gone (Tasks 2 and 3).
3. Focus still returns to the button that opened a form, and to the row after `Track again` (Task 1).
4. The keyboard doesn't cover the save button or the open form's fields (Tasks 1 to 3).
5. `For Takumi` never names the wrong dog, and its absence blocks nothing if the dogs don't load (Task 2).

## Tests that change, because the design does

| Test | Now checks | Will check |
| --- | --- | --- |
| `sometimes.spec.ts`, "a repeat and its unit have a row each in a card" | The form inside the dog's card | The same sizes, with the form on the page |

No other test should need a change. The wording, labels and roles that the rest look for all stay. Any that fails is treated as a bug in the change.

---

### Task 1: Settings

**Files:**
- Modify: `frontend/src/screens/Settings.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/{settings,sometimes}.spec.ts`

- [ ] **Step 1: Write the failing tests:**
  - `Back to Today` leads to Today. The tab bar is there, and no tab is marked.
  - A vaccine's row says `Vaccine`, a med's `Every 3 months`, and one without a repeat `Med`.
  - A row is at least 52px high, and a tap at its right edge opens it.
  - No `.card` or `.form-rows` is inside another, with both forms open.
  - Opening the form for Enzo leaves Takumi's card as it was. `Cancel` brings the row back with focus on it.
  - A dog with nothing yet shows only `Add a vaccine or med`.
  - With `/dogs` failing, `Theme` can still be changed.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run all tests, then commit:** `feat: give each dog one card in settings`

---

### Task 2: The edit screens

**Files:**
- Modify: `frontend/src/screens/Settings.tsx`, `frontend/src/forms/{DogForm,ItemForm}.tsx`, `frontend/src/components/Layout.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/{settings,sometimes}.spec.ts`

**Interfaces:**
- `RECORD_FORMS` in `Layout.tsx` also matches `/settings/dogs/:id` and `/settings/items/:id`.
- `EditItem` loads `/dogs` for the note. Without an answer there is no note, and no error either, because the form doesn't need it.

- [ ] **Step 1: Write the failing tests:**
  - Neither screen has a tab bar. `Back to Settings` leads there, also from an item that is gone.
  - With a Rabies for each dog, each one's screen names its own dog. With `/dogs` failing, the form still saves.
  - `Save` is at the bottom of an 844px screen, with `Delete` or `Stop tracking` under it.
  - `Delete` is in `--overdue-accent` and `Stop tracking` in `--accent`, both without a fill.
  - Opened from `Date needed`, `Next due` still has focus and is in view.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run all tests, then commit:** `feat: give the settings forms a header of their own`

---

### Task 3: Setup

**Files:**
- Modify: `frontend/src/screens/Setup.tsx`, `frontend/src/components/Layout.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/{settings,sometimes}.spec.ts`

**Interfaces:**
- `RECORD_FORMS` also matches `/setup`.
- The close button shows once `/dogs` has answered with at least one dog, or has failed. It leads to Today.

- [ ] **Step 1: Write the failing tests:**
  - With no dogs there is no tab bar and no close button.
  - After `Add another dog` there is a close button, and it leads to Today.
  - `Added so far` has the name and the due date, or `No due date`.
  - `/setup?dog=9999` says what is wrong, and `Done` leads out.
  - The only filled button on each step is the form's own.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement,** and remove `.dog-title`, `.card .form-rows` and any other style that nothing uses
- [ ] **Step 4: Run all tests, then commit:** `feat: restyle first-run setup`

---

### Task 4: Look at it, and hand over

- [ ] **Step 1: Take screenshots** of Settings, Settings with a form open and with `Not tracked`, both edit screens, and both steps of setup at 390px, and of the long names at 320px with 200% text. Take each in both themes. Compare Settings with its drawings and fix what differs.
- [ ] **Step 2: Update the style guide:** Settings, the open form, the text button for `Stop tracking`, and setup
- [ ] **Step 3: Write `docs/superpowers/step-r7-handover.md`:** what changed, what differs from this plan, what is left
- [ ] **Step 4: Run all tests, then commit:** `docs: hand over the new settings screens`
- [ ] **Step 5: Stop for the owner's check on an iPhone,** in both themes, in Safari and from the Home Screen
  - Settings: open each kind of row, add a med, cancel one, and stop and restart tracking.
  - With the keyboard open, the field being typed in stays in view, also in a form halfway down Settings.
  - The theme changes at once, and is still there after closing the app.
  - With the phone's largest text, nothing is cut off.
  - Setup only shows with no dogs, so check it on an empty database, never by deleting real records.
