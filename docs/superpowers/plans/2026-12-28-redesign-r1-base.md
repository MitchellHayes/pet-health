# Redesign R1: Base Implementation Plan

> **For agentic workers:** Implement this plan task by task, in order. Steps use checkbox (`- [ ]`) syntax for tracking. Read `docs/superpowers/step-4-handover.md` and `docs/design/STYLE_GUIDE.md` first.

**Status:** approved by the owner on 2026-12-28.

**Goal:** Every screen uses the new colors, type, buttons, form rows, segments, tab bar, messages and dialogs, and everything the app does today still works.

**Architecture:** Nearly all of it is in `tokens.css` and `base.css`. Only the shared parts change their markup: `Field`, `Layout`, `Message`, `Modal`, `ConfirmDialog` and the theme choice. No change to the server, the API, saving, undo, drafts, sign-in or offline.

**Sources:** `docs/design/STYLE_GUIDE.md` for look, `SPEC.md` for data, rules, security and wording

**Drawings:** `StyleGuide`, `NewDelete` and `NewDeleteDark` in `mockups/redesign/`. For the tab bar, `NewToday`. For the segments, `NewAdd` and `NewSettings`.

**Before the first change,** on 2026-12-28: 730 backend, 203 unit and 317 browser tests pass.

## Decided by the owner

1. **The step 4 iPhone check is done.**
2. **The chosen tab and segment get a thin ring,** 1.5px in `--muted`. As drawn, `--raised` on `--card` has a contrast of 1.23 in light and 1.28 in dark, and WCAG 2.2 AA asks for 3 for what shows which one is chosen.
3. **The tab bar stays on forms until R4,** which brings the drawn close button. `+` on the Add screen is how a fresh form is opened there today.

## What the drawings show that the app can't do yet, or that conflicts

| Drawing or guide | Today, or in the spec | In this plan |
| --- | --- | --- |
| A date reads `Today, Dec 28`, and an empty one `Add date` | The browser decides how a native date looks, and on an iPhone an empty one is blank | The words are drawn over the native control, which still opens the phone's own picker. See Task 4. |
| Dates and choices are drawn as buttons | The guide asks for a real `<label>` and native control | The guide wins |
| Every row has a chevron, also a typed one such as Clinic | | As drawn |
| `Given` | `Date given` | Unchanged until R4, which redraws that form |
| `Delete record` | `Delete` | The new look now, the words in R4 |
| `Copy the next date from the paperwork` | `Copy the due date from the paperwork` | Unchanged: the spec wins on wording |
| Proof's tab bar is `#EDF1EF` | The guide says `--raised`, `#E3E9E6` | The guide's, in R6. Until then Proof has the light bar of the other screens. |
| The dimming behind a dialog is 45% in light and 72% in dark | 60% in both, and the guide has no token | A new token, `--backdrop`, also added to the guide |
| `Cancel` is last but gets focus first | It is first on the screen for that reason | Moved last, and focused by the dialog. See Task 6. |
| One main button a screen | Today, setup and a new vaccine inside Add have several | All but one take the second style. Today gets its real main button in R2. |
| No outlined cards, and no card in a card | Dark cards have an outline, and a new vaccine is an outlined box inside a form | Outlines go. The box becomes its own card of rows. |
| Dog faces on discs, a 64px weight, the paperwork row | | R4 |
| `SPEC.md` has its own color table, with other values | The guide wins on look | The table is replaced by a link to the guide |

## Global Constraints

- All paths are relative to the repo root. Run frontend commands from `frontend/` and backend commands from `backend/`.
- "Restyle, don't rewrite." Every control keeps its name, role and order, except where this plan says so.
- "No new hex values, libraries, fonts or third-party requests."
- "**Never calculate a vaccine's next due date.**" Nothing here touches dates, only how they are shown.
- "Never loosen a size, contrast or accessibility check." `e2e/measure.ts` and `expectAccessible` stay as they are.
- "Fake health data only." None of the drawings' data goes into the app or its tests.
- Both themes, at 390px and 320px wide, at 200% text, and with the long names.
- Work directly on `main`. All backend, unit and browser tests pass before every commit.

## Decisions made in this plan

- **Later screens keep their layout.** Today, the dog profile and Proof get new colors, weights and buttons only. Their big sizes, such as 38px for the headline, come with their own stage.
- **Old tokens go when their last user goes.** R1 removes `--card-outline`, `--segment-track`, `--segment`, `--tab-bar`, `--tab-bar-line` and `--on-accent`. `--overdue-card` stays until R2, `--chart-fill` until R3, and `--choice-outline` and the `--attach` ones until R4. Any that turn out to be unused earlier go earlier.
- **New tokens are added when first used,** so none sit there unused: `--track`, `--faint` and the dog discs come with their screens.
- **Long names in a closed list wrap.** Today they are cut off, which step 3 accepted as a limit. The guide says text is never cut off, and the words drawn for dates solve this too.
- **The theme choice stays a set of radio buttons,** styled as segments. Its tests don't change, and a keyboard works as before.
- **`+` stays inside the `Main` navigation** for screen readers, though it is drawn beside the bar. It moves to the end.

**Not in this stage:** anything on Today, the profile, forms, paperwork, Proof or Settings that isn't one of the shared parts (R2 to R7).

## Review Focus

1. On an iPhone, a tap anywhere on a date row opens the picker (Task 4).
2. A keyboard on a computer can still type a date, and sees what it types (Task 4).
3. At 320px and 200% text, a long delete question starts at its title, though `Cancel` has focus (Task 6).
4. Nothing is hidden behind the floating bar at the end of any page, with and without a message (Task 3).
5. Signing in again, Undo and drafts work as before on every form (all tasks).

## Tests that change, because the design does

| Test | Now checks | Will check |
| --- | --- | --- |
| `shell.spec.ts`, the light background, and `proof.spec.ts`, "the screen is light" | `rgb(241, 243, 241)` | `rgb(244, 246, 244)` |
| `shell.spec.ts`, "the tab bar opens each screen" | Today, Dogs, Add, Proof | Today, Dogs, Proof, Add |
| `add.spec.ts`, "dropdowns and dates are as tall as other fields" | The two dates are side by side | One is under the other, each as wide as the card. The height and `appearance` checks stay. |
| `sometimes.spec.ts`, "a repeat fits beside its unit" | Side by side at 360px | One row each, as wide as the card, nothing cut off |

Any other test that fails is treated as a bug in the change. If one more has to change, the handover says which and why.

---

### Task 1: The design files and the spec

**Files:**
- Add to git: `docs/design/`, `mockups/redesign/`, this plan
- Modify: `SPEC.md`

The copies of `PROMPT.md` and `STYLE_GUIDE.md` at the top of the repo are the same as those in `docs/design/`. They are left alone and not committed.

- [ ] **Step 1: Look.** Replace the font line, the color table and the sizes with a link to the style guide. Keep that the theme follows the phone, with an override in Settings.
- [ ] **Step 2: Screens.** Point each row at its new drawings, by the table in `docs/design/PROMPT.md`. Add rows for editing, the paperwork viewer and logging from one page.
- [ ] **Step 3: The introduction.** It says that `mockups/` holds the approved screens. Say that those are in `mockups/redesign/`, that the older ones are out of date except for Labs, and that the guide wins on look.
- [ ] **Step 4: Commit:** `docs: add the redesign and point the spec at it`

---

### Task 2: Colors, type and buttons

**Files:**
- Modify: `frontend/src/styles/{tokens,base}.css`
- Modify, class names only: `Today.tsx`, `Setup.tsx`, `ItemForm.tsx`, `Settings.tsx`, `Edit.tsx`
- Test: `frontend/e2e/{shell,proof}.spec.ts`

| Part | Look |
| --- | --- |
| Main | `--primary`, 56px high, full width, 17px |
| Second (`.secondary`) | `--raised`, no border, 52px, or 44px in a row |
| Text (`.quiet`) | `--accent`, no background, 44px |
| Delete on the screen | `--overdue-accent` text, no background |
| Delete in a dialog (`.danger`) | Filled red |
| Card | Radius 22px, no outline |
| Problem | Red text with the warning mark, no red box |

- `h1` is 28px, or 24px beside a back button. `h2` is 20px. Headings, buttons and labels are 600. Everything uses tabular numbers.
- Today's headline, the dog's name and Proof keep their sizes until R2, R3 and R6.
- [ ] **Step 1: Change the expected light background in the two tests, and see them fail**
- [ ] **Step 2: Tokens, then type, then buttons and cards**
- [ ] **Step 3: Search for hex values outside `tokens.css` and the dog drawings.** Three are in `base.css` now: two on Proof's rabies card and one behind the dog's name in the dark. Use tokens for them.
- [ ] **Step 4: Run all tests, then commit:** `feat: use the new colors, type and buttons`

---

### Task 3: Tab bar and messages

**Files:**
- Modify: `frontend/src/components/{Layout,Message}.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/shell.spec.ts`

- The bar is `--card`, fully round, 64px high, with 52px tabs and the new icons. The round `+` beside it is 64px and `--primary`. Content fades out behind both.
- The faded part lets taps through, so a row half behind it still opens.
- It stays clear of the bar at the bottom of an iPhone and of the camera, as now.
- A message is a `--primary` pill above the bar, with `Undo` underlined and a dismiss button. A long one still wraps and scrolls. The live region still stays in the page.
- The note that the phone is offline becomes a pill of the same width.
- `scroll-padding-bottom` follows the new heights.
- [ ] **Step 1: Change the order in the tab bar test, and see it fail**
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests,** mainly "focus in what stays at the bottom does not move the page" and every "is well built"
- [ ] **Step 4: Commit:** `feat: float the tab bar and messages`

---

### Task 4: Form rows

**Files:**
- Modify: `frontend/src/components/Field.tsx`, `frontend/src/forms/{EventForm,VisitForm,WeightForm,ItemForm,DogForm}.tsx`, `frontend/src/screens/LogPage.tsx`, `frontend/src/styles/base.css`
- Create: `frontend/src/components/Rows.tsx`, the card around rows
- Test: `frontend/e2e/{add,sometimes,log-page}.spec.ts`

**Behavior**
- A card of rows, each at least 56px: the label on the left in `--muted`, the value on the right in 600, then a chevron. With large text or a long value, the value goes under its label.
- **Dates and lists:** the native control fills the row. Its value is drawn over it as words, hidden from screen readers, which read the control itself. A tap on the words goes to the control. While a date has focus from a keyboard, the native text shows instead, so that typing is visible.
- **Words:** `Today, Dec 28` for today, `Oct 14, 2026` otherwise, and `Add date` in `--accent` when empty. A list shows its chosen name, or `Choose one`.
- **Typed values** are the input itself, right-aligned, with `Add` as its placeholder.
- **Notes** keep their label above and grow downward. A checkbox is a row with the box on the right.
- Hints go under the card. An error goes under its row, in red with the warning mark, and is announced as before.
- `id`, `name`, `aria-describedby` and `aria-invalid` stay as they are, because focus after an error and the drafts depend on them.
- Order, labels and what is saved don't change.

- [ ] **Step 1: Try one date row first,** before converting any form. In Chrome: tap, type, clear, and the size checks. Its risk is on the iPhone: if a tap on the words doesn't open the picker there, the native control goes on top and the words below it.
- [ ] **Step 2: Change the two layout tests, and add these. See them fail.**
  - An empty date reads `Add date`, today's reads `Today`, and typing one from the keyboard saves that date.
  - A 100-character vaccine name is readable in full in its closed list.
  - At 390px, no part of a date row on the "log from one page" screen is closer than 12px to the card's edge. This is the calendar icon problem in `PROMPT.md`.
- [ ] **Step 3: Implement, one form at a time**
- [ ] **Step 4: Run all tests, then commit:** `feat: show forms as rows`

---

### Task 5: Segments

**Files:**
- Modify: `frontend/src/screens/Settings.tsx`, `frontend/src/styles/base.css`

- The track is `--card` and the chosen part `--raised`, both fully round, with 44px parts, and the ring around the chosen one.
- Used for the kind of record on Add, the theme, and Vaccine or Med in a new item. The dog switch on Proof uses the same class and follows along until R6.
- With large text the parts wrap onto a second line, as now.
- [ ] **Step 1: Implement**
- [ ] **Step 2: Run all tests, then commit:** `feat: restyle the segments`

---

### Task 6: Dialogs

**Files:**
- Modify: `frontend/src/components/{Modal,ConfirmDialog}.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/dog.spec.ts`

- On a phone, a sheet 8px from the sides and the bottom, radius 30px, clear of the bar at the bottom of an iPhone. Centered from 520px wide.
- The buttons are stacked: the action, the other choice, `Cancel`.
- `Cancel` gets focus on opening, without scrolling, so a long question still starts at its title. Escape still cancels, and focus still goes back to where it was.
- The paperwork viewer uses the same `Modal` and keeps its size and its close button at the top.
- [ ] **Step 1: Write the failing tests.** `Cancel` is last and has focus on opening, with one and with two other buttons. At 320px and 200% text, the title is in view.
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: open dialogs as a sheet`

---

### Task 7: Look at every screen, and hand over

- [ ] **Step 1: Screenshots of every screen in both themes,** at 390px and 320px and at 200% text, from the test database. Look at each, next to its drawing where R1 has one, and fix what differs.
- [ ] **Step 2: "Log vaccines from one page" at 390px in Chrome:** the date rows are clear of the right edge.
- [ ] **Step 3: Update the style guide:** `--backdrop`, the ring, how a date row is built, and anything else that was added.
- [ ] **Step 4: Remove tokens and classes that nothing uses**
- [ ] **Step 5: Write `docs/superpowers/step-r1-handover.md`:** what changed, what differs from this plan, what is left
- [ ] **Step 6: Run all tests, then commit:** `docs: hand over the redesign's base`
- [ ] **Step 7: Stop for the owner's check on an iPhone,** in both themes. The browser tests run only in Chromium, so Safari is checked by hand.
  - A tap on the label, the words and the chevron of a date each open the picker, and so do lists.
  - An empty date reads `Add date`, also after clearing one.
  - The date rows on "log from one page" are clear of the right edge.
  - The tab bar and the sheet are clear of the bottom of the screen, also from the Home Screen.
  - The keyboard doesn't push the tab bar over the field being typed in.
  - Largest text size: nothing is cut off, and the tab bar is still usable.
