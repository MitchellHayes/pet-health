# Redesign R4: Forms Implementation Plan

> **For agentic workers:** Implement this plan task by task, in order. Steps use checkbox (`- [ ]`) syntax for tracking. Read `docs/superpowers/step-r3-handover.md` and `docs/design/STYLE_GUIDE.md` first.

**Status:** approved by the owner on 2026-12-28.

**Goal:** Logging, editing and deleting a record look as drawn: a title that says what is logged, two large faces, one card of rows, the paperwork as a row and one main button. Everything the forms do now still works.

**Architecture:** Only the frontend changes. How records are saved, checked and kept as drafts (`useRecordForm`, `useDraft`, `useEdits`, `useSubmit`) is not touched.

**Sources:** `docs/design/STYLE_GUIDE.md` for look, `SPEC.md` for data, rules, security and wording

**Drawings:** `NewAdd`, `NewAddPaper`, `NewEdit`, `NewDelete` and their dark versions in `mockups/redesign/`

**Before the first change,** after R3: 747 backend, 257 unit and 336 browser tests pass.

## Decided by the owner

**Close goes back to where the form was opened.** The back arrow on the Add screen always leads to Today, and the drawing's Close does too. But `+` on a dog's page now opens the form for that dog, so closing it would lose your place. It goes back to the dog's page if the form was opened there, and to Today otherwise.

## What the drawings show that the app can't do yet, or that conflicts

| Drawing or guide | Today, or in the spec | In this plan |
| --- | --- | --- |
| No tab bar on forms | It is there, and `+` on a form opens a fresh one | It goes from the four record forms. A fresh form is Close, then `+`. The offline note and messages stay. |
| `Log a vaccine`, `Log a med` and so on | `Add a record` for every kind | As drawn, and it follows the kind picked. `+` is still called `Add a record`. |
| `NewAddPaper` has no Vaccine, Med, Visit, Weight | They are always there | They stay, also with a file attached. |
| `More details` on a visit | A visit has nothing more to fill in | Left out. Notes are the last row of the card, as drawn. |
| Notes as a row with its value on the right | A box for several lines, with its label above, as the guide says | It stays a box, in the card. |
| `Add reason`, `Add notes`, and in another drawing only `Add` | `Add` | `Add`, as the guide says |
| `Last time: 18.6 lb on Dec 19` under a new weight | Not shown | As drawn, from the weights the form already loads. `No weights yet` without any. If they can't be loaded, no line. Not when editing. |
| `Added by mitchell` under the title of a record being edited | Only in the question before deleting | As drawn for vaccines and meds. The app doesn't record who added a visit or weight, so those have no line. |
| `Given`, `Weight in pounds`, `Delete record`, `Add the paperwork` | `Date given`, `Weight (lb)`, `Delete`, `Attach a photo or PDF` | As drawn. The button in the dialog stays `Delete` or `Delete both`. |
| A chosen dog is only a colored disc | A teal border | The disc and a ring, as on the segments: the disc alone is too close to the page's color to show which one is chosen. |
| Two dogs | Any number | Faces wrap onto more lines. A dog that isn't Takumi or Enzo gets `--raised` as its disc. With one dog there is no choice, as the guide says. |
| An attached file and an empty row | Also uploading, failed, and a list of files already uploaded | All stay, in the same card. |

## Global Constraints

- All paths are relative to the repo root. Run frontend commands from `frontend/` and backend commands from `backend/`.
- "Restyle, don't rewrite." Saving, Undo, drafts, sign-in and offline behavior stay exactly as they are.
- "**Never calculate a vaccine's next due date.**" Only a med that repeats gets a suggestion, as now.
- "Use the tokens. No new hex values, libraries, fonts or third-party requests." `--takumi-disc` and `--enzo-disc` come from the guide's table.
- "Never loosen a size, contrast or accessibility check."
- "Fake health data only. Don't copy the drawings' data into the app or its tests."
- Both themes, at 390px and 320px wide, at 200% text, and with the long names.
- No before and after screenshots. One look at the finished screens is enough.
- Work directly on `main`. All backend, unit and browser tests pass before every commit.

## Decisions made in this plan

- **Which screens lose the tab bar:** `/add`, `/events/:id`, `/visits/:id` and `/weights/:id`. Logging from one page follows in R5, Settings and setup in R7.
- **Messages on a form** float at the top, below the Close button, so they never cover the save button. It is the same live region, moved only by style, so that screen readers don't miss one.
- **Closing during a save** works as leaving does now: the save goes on, and a message says how it went.
- **The save button** is at the bottom of the screen when the form is short, and after the last row when it is long. It isn't pinned: with the keyboard open it would cover the fields.
- **`Try again`** after a failed upload becomes a second-style button, so that Save stays the only filled one.
- **Removing an attached file** is an x named `Remove rabies.pdf`. It still doesn't ask first, because nothing changes until Save.
- **The weight** is 64px, held back by the width of the screen with large text. It is still a real labeled field with its error under it.
- **Tokens:** `--choice-outline`, `--chart-fill` and the three `--attach` ones go. `Already logged` gets `--raised`.

## Building R5 at the same time

The owner wants an agent to build R5 alongside this. It starts from Task 1's commit, in its own worktree.

- **R4 owns** `Add.tsx`, `Edit.tsx`, everything in `forms/`, `Attach.tsx`, `DogPicker.tsx`, `Field.tsx` and `Layout.tsx`. **R5 owns** `LogPage.tsx`, `Document.tsx` and `Pages.tsx`.
- **Both touch** `base.css`, the style guide and the shared browser tests. R5 keeps its styles in the paperwork section. R4 is finished first, then R5 is brought up to date with it and all tests run again before it goes to `main`.
- The browser tests use a fixed server, so the two don't run them at the same moment unless R5's worktree gets its own port.

**Not in this stage:** the viewer and logging from one page (R5), Proof (R6), Settings and setup (R7).

## Review Focus

1. No way to lose typing or save twice that the tab bar used to prevent: Close, Back and `+` during a save (Task 1).
2. Messages and the offline note are still seen and announced on forms, and cover neither Close nor Save (Task 1).
3. The dog a record is for is clear, in both themes and without color (Task 2).
4. A file still can't be saved for the wrong dog, and Save still waits for an upload (Task 4).
5. 100-character names, 320px wide and 200% text, above all the weight and the faces (Tasks 2 and 3).

## Tests that change, because the design does

| Test | Now checks | Will check |
| --- | --- | --- |
| `add.spec.ts`, the title and field names | `Add a record`, `Date given`, `Weight (lb)` | The new words. The same names change in `dog`, `settings`, `sometimes`, `everywhere` and `records.test.tsx`. |
| `add.spec.ts`, "the + does nothing during a save" | `+` is disabled on the form | There is no `+` on the form. That the saved date stays behind is still checked. |
| `add.spec.ts`, "the + opens a fresh form, also from the form itself" | `+` pressed on a half-filled form | Close, then `+`, gives a fresh form |
| `add.spec.ts`, going back and leaving during a save | Leaves with `+` and the tabs | Leaves with Close and Back. What must be true afterwards stays. |
| `shell.spec.ts`, the tab bar | Every screen, `+` marked as current on Add | No tab bar on Add, and Close leads back |
| `attach.spec.ts`, `offline.spec.ts`, `sometimes.spec.ts` | `Attach a photo or PDF`, `Remove` | `Add the paperwork`, `Remove` with the file's name |
| Every test that deletes a record | `Delete` on the screen | `Delete record`. The dialog's words stay. |

Tests for lost answers, double taps, drafts, signing in again and two people at once keep what they check. Any other test that fails is treated as a bug in the change.

---

### Task 1: A form's own header, without the tab bar

**Files:**
- Create: `frontend/src/components/FormHeader.tsx`
- Modify: `frontend/src/components/Layout.tsx`, `frontend/src/screens/{Add,Edit}.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/{add,shell,dog,offline,everywhere}.spec.ts`

- Adding: the title in 28px on the left, a round Close button on the right. Editing: a round back button, then the title in 24px with `Added by mitchell` under it.
- Close goes to the dog's page the form was opened from, otherwise to Today. After a page load or signing in it still leads somewhere sensible.
- A record that no longer exists keeps its way to the dogs.
- [ ] **Step 1: Write the failing tests:** no tab bar on the four forms and still there elsewhere, Close from both places and after a reload, the title for each kind, a message and the offline note on a form at 320px and 200% text, and leaving during a save
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: give forms a header of their own`. R5 can start from here.

---

### Task 2: Choosing the dog, and the rows

**Files:**
- Modify: `frontend/src/components/{DogPicker,Field}.tsx`, `frontend/src/forms/{EventForm,VisitForm,useRecordForm}.tsx`, `frontend/src/styles/{tokens,base}.css`
- Test: `frontend/e2e/{add,sometimes,everywhere}.spec.ts`, `frontend/src/forms/records.test.tsx`

- Faces are 78px on a 104px disc, with the name under them. They shrink before they overflow.
- `Date given` becomes `Given`. A visit's notes move into its card. `More details` is a full-width row with an arrow that turns when it is open.
- [ ] **Step 1: Write the failing tests:** one, two and three dogs, the longest name, the chosen dog without color, and the order of a visit's fields
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: choose the dog by its face`

---

### Task 3: Weight

**Files:**
- Modify: `frontend/src/forms/{WeightForm,useRecordForm}.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/{add,dog}.spec.ts`, `frontend/src/forms/records.test.tsx`

- [ ] **Step 1: Write the failing tests:** the last weight for each dog, two on the last day, none yet, a list that can't be loaded, no line when editing, and the error under the number
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: enter a weight in large type`

---

### Task 4: Paperwork, and deleting

**Files:**
- Modify: `frontend/src/components/Attach.tsx`, `frontend/src/screens/Edit.tsx`, `frontend/src/styles/{tokens,base}.css`
- Test: `frontend/e2e/{attach,dog,settings,today,offline,sometimes}.spec.ts`

- Empty: one card with `Add the paperwork`, `Photo, scan or PDF`, and `Use a file already uploaded` under it when there are any. Attached: the thumbnail, the name, `View` and the x, then `Log more vaccines from this page` where it shows now.
- `Delete record` is red text under Save. The dialog already looks as drawn from R1.
- [ ] **Step 1: Write the failing tests:** the new names, the longest file name, focus after removing a file, and one filled button in every state
- [ ] **Step 2: Implement, then remove the tokens and styles nothing uses**
- [ ] **Step 3: Run all tests, then commit:** `feat: show paperwork as a row on forms`

---

### Task 5: Look at it, and hand over

- [ ] **Step 1: Look once at the finished screens** next to their drawings: each kind of record, one with a file, one being edited and the delete question, at 390px in both themes, and at 320px with 200% text. Fix what is wrong.
- [ ] **Step 2: Update the style guide** with what wasn't drawn: messages on forms, the ring around the chosen dog, uploading and failed
- [ ] **Step 3: Write `docs/superpowers/step-r4-handover.md`:** what changed, what differs from this plan, what is left
- [ ] **Step 4: Run all tests, then commit:** `docs: hand over the new forms`
- [ ] **Step 5: Stop for the owner's check on an iPhone,** in both themes
  - Close returns to where the form was opened, from Today and from a dog's page.
  - With the keyboard open, the fields and Save can be reached and nothing covers them.
  - The date and vaccine pickers open from anywhere on their row.
  - The large weight field brings up the number keys.
  - A photo from the camera and a PDF from Files both attach, and x takes them off.
  - `Delete record` asks first, with Cancel at the bottom.
