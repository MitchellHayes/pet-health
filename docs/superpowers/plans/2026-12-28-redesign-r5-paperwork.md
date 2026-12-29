# Redesign R5: Paperwork Implementation Plan

> **For agentic workers:** Implement this plan task by task, in order. Steps use checkbox (`- [ ]`) syntax for tracking. Read `docs/superpowers/step-r3-handover.md`, `docs/superpowers/plans/2026-12-28-redesign-r4-forms.md` and `docs/design/STYLE_GUIDE.md` first.

**Status:** approved by the owner on 2026-12-28.

**Goal:** A file opens under its name with its pages and two clear buttons. When several vaccines are logged from one page, the page stays in view while the rows scroll. Everything both screens do now still works.

**Architecture:** Only the frontend changes, nearly all of it in `Document.tsx`, `LogPage.tsx` and their styles. How the records are saved, undone and kept as a draft is not touched.

**Sources:** `docs/design/STYLE_GUIDE.md` for look, `SPEC.md` for data, rules, security and wording

**Drawings:** `NewFile`, `NewLogPage` and their dark versions in `mockups/redesign/`

**Before the first change,** after R4's Task 1: _to be filled in_ backend, _to be filled in_ unit and _to be filled in_ browser tests pass. They were not run for this plan.

## Decided by the owner

1. **A file you open has no tab bar,** as drawn. Back leads to the dog, as now.
2. **`Make the page larger` fills the full width of the sheet with the page,** and a pinch zooms in on small print. No new controls. Until now the sheet's margins made the page slightly narrower there than on the screen behind it, about 334px against 350px on a 390px phone.

## What the drawings show that the app can't do yet, or that conflicts

| Drawing or guide | Today, or in the spec | In this plan |
| --- | --- | --- |
| `Takumi, 1 page` under a file's name | Not shown. A file knows its dog's number, not the name. | As drawn. The name comes from `/today`, or from the saved proof when offline. If neither has it, the line is only `1 page`. |
| The page is drawn as one picture that fits the screen | Up to 10 pages, one under the other | All pages stay, in their full height. The buttons come after the last one, as now. |
| Nothing about files over 10 pages, or a page that doesn't load | `Showing 10 of 14 pages`, `Couldn't show page 1` with `Try again`, `Loading page 1…` | All stay, in the new style. |
| Nothing for an original that doesn't load | A card with `Try again` as a filled button | It stays, but `Try again` becomes a second-style button, so that only one is filled. |
| An icon on the page, `Make the page larger` | A wide button above it, `Make it larger` | As drawn. The page is white in both themes, so the icon is dark in both, as drawn. |
| A row is headed by its vaccine | `Record 1` above a form | As drawn. `Record 1` stays as the group's name for screen readers. |
| `Remove Rabies` | `Remove record 1` | An x, still named `Remove record 1`: two rows can be for the same vaccine, and one can have none yet. With a single row there is no x, as now. |
| `Given` and `Next due` side by side | One under the other | As drawn where both fit, otherwise one under the other |
| The arrow right beside the vaccine's name | A native list, as the guide wants | The list stays native, so its arrow is at the end of its row. |
| `Clinic for all of them` | `Clinic`, with `For all of them` under it | As drawn |
| A clock beside `1 vaccine has no due date…` | No icon | A question mark. In the guide the clock means due soon, and the question mark means date needed. |
| No hint about due dates | `Add a row for each vaccine…` with what to do if no date is printed | It stays, because the spec wants a blank date rather than a guess. |
| No `Already logged`, no errors, no form for a new vaccine | All there | All stay, inside the row's card. |

## Global Constraints

- All paths are relative to the repo root. Run frontend commands from `frontend/` and backend commands from `backend/`.
- "Restyle, don't rewrite." These keep their behavior, and their tests keep what they check:
  - All rows are saved together or not at all, and a bad one is marked.
  - `Undo` deletes them all, says what is left if it fails halfway, and deletes the file only if it was uploaded for this.
  - A lost answer never logs anything twice, also after a reload.
  - What the other person just logged is shown before saving.
  - Typing outlasts a reload and signing in again. What was typed on the Add form comes along.
  - `Share original` sends the untouched file under its own name, or downloads it.
  - Paperwork saved for proof opens offline.
- "**Never calculate a vaccine's next due date.**" A row's date starts empty, or with what was typed on the Add form.
- "Use the tokens. No new hex values, libraries, fonts or third-party requests."
- "Never loosen a size, contrast or accessibility check."
- "Fake health data only. Don't copy the drawings' data into the app or its tests."
- Both themes, at 390px and 320px wide, at 200% text, and with the long names.
- No before and after screenshots. One look at the finished screens is enough.
- All backend, unit and browser tests pass before every commit.

## Building it beside R4

**Needs from R4:**

| What | R4's task | If it isn't there yet |
| --- | --- | --- |
| Screens without a tab bar, with the offline note and messages kept | 1 | R5 can't start |
| `FormHeader` with a back button, a title and a line under it | 1 | R5 can't start |
| `Given` instead of `Date given` | 2 | Not blocked. R5 renames the label in `LogPage.tsx` itself. |
| `Already logged` on `--raised` | 4 | Not blocked. The rows here share that style and change with it. |
| The attached file as a row | 4 | Not blocked. It only links here. |

**Who changes what**

- **R5 owns** `LogPage.tsx`, `Document.tsx`, `Pages.tsx` and `log-page.spec.ts`.
- **R4 owns** `Attach.tsx`, `Field.tsx`, `Layout.tsx`, `EventForm.tsx`, `Add.tsx` and `Edit.tsx`. R5 needs one small change in `Layout.tsx`, listed below.
- **What others import stays as it is:** `LogStart` from `LogPage.tsx` (`EventForm.tsx`), and `Thumbnail` and `PagesDialog` from `Pages.tsx` (`Attach.tsx`, `OtherPaperwork.tsx`, `Proof.tsx`).

**Files both touch**

| File | R5's part | How to keep the merge small |
| --- | --- | --- |
| `frontend/src/styles/base.css` | From `.pages img` to the end of `Logging several vaccines from one page` | Fields in a row are restyled under `.line`, never in `.field` itself. `.attach`, `.uploading` and `.pages` share one rule: neither stage rewrites it. |
| `frontend/src/components/Layout.tsx` | `/documents/:id` and `/documents/:id/log` join the screens without a tab bar | R4 keeps those screens in one list, and R5 adds two lines to it |
| `docs/design/STYLE_GUIDE.md` | `Log vaccines from one page`, and a new entry for a file | Only in R5's last task, after R4 is in |
| `frontend/e2e/sometimes.spec.ts` | "several vaccines from a file, with errors and a new one" | R4 leaves `Date given` alone in that one test |
| `frontend/e2e/attach.spec.ts` | "the original is shared…", "a page that will not load…", "a file that is gone" | R4 changes only the tests about attaching and deleting |
| `frontend/e2e/everywhere.spec.ts` | The two file screens | No change expected. If one is needed, only those entries. |

**Two things for R4 to know**

- **Messages.** R4 moves them to the top of a form, below Close. Here the page is pinned there, and a message would cover it. On this screen they stay at the bottom, where they are now. R4's style should therefore apply only to its own four screens.
- **Old styles.** `.screen-title` and `forms/pending.ts` are still used here until R5 is in. Whichever stage lands last removes what nothing uses.

**The worktree**

- It starts at the commit of R4's Task 1, on its own branch. It goes to `main` after R4 is finished, brought up to date first, with all tests run again.
- It needs its own `frontend/node_modules` and `backend/.venv`. The browser tests start the server from the `.venv` beside them.
- **Browser tests take turns.** Both would use the same ports, from 8020 up, and the second run refuses to start. `playwright.config.ts` isn't changed for this.

## Decisions made in this plan

**The pinned page**

- **Size:** the whole strip, with its space around, is a third of the screen. It uses the height with Safari's toolbars showing (`svh`), so it doesn't change size while scrolling. The page scrolls inside it, and reaching its end doesn't move the form.
- **When it isn't pinned:** below 40rem of height, which is 640px at normal text size and 1280px at 200%. It then scrolls away with the rest, at the same height. Today the limit is 800px. That is more than Safari leaves on many iPhones, so there it is likely never pinned now unless the app is on the Home Screen.
- **How:** by a `top` worked out from the height and `rem`, not by a media query. `rem` in a media query ignores the text size set on the page, which is also how the tests make text large.
- **With the keyboard open:** the strip stays pinned, because a tag number is copied from it. On iPhone the keyboard covers the lower part of the page without making the page shorter. A field that gets focus is scrolled to just below the strip, where the two shouldn't overlap: about 280px of strip and 300px of keyboard leave room on an 844px screen. Only the tag number, the clinic and a new vaccine's name open the keyboard. Dates and the list open the phone's own pickers.
- **If the iPhone check shows a covered field,** the fallback is to unpin the strip while something is typed.
- **With keyboard focus:** Tab goes from Back to the page, which arrow keys scroll, then to the icon, then to the rows. `scroll-padding-top` keeps every focused control below the strip, also in a row just added and at the first error. It is zero when the strip isn't pinned.

**The rows**

- One card for each, 22px round. The vaccine's name is a 17px list with the x beside it. Under it are fields on `--raised`, 14px round, with their label above in 13px.
- The form for a new vaccine sits inside the card, below the list, with fields of the same kind. It gets no card of its own.
- Errors stay under their field, and across the whole card where two fields are side by side.

**The calendar icons.** `PROMPT.md` asks to check that they no longer press against the right edge at 390px.

- Since R1 the browser's own icon is see-through, and the words are drawn instead. The new fields have no icon or arrow, only the date, with 12px on each side.
- The test "dates stay clear of the edge of their card" stays, at 390px and 320px, and also measures from the field to its card. It checks a date while it is being typed too, when the control itself shows.
- The tests run only in Chromium. Safari is checked by hand, on an iPhone and once on the Mac.

**A file.** `Log vaccines from this page` is the filled button and `Share original` the second one, as now.

**Not in this stage:** attaching a file (R4), certificates on Proof (R6), and filling in rows from a PDF (phase 4).

## Review Focus

1. The strip never covers a focused field, an error or a new row, at any size and with the keyboard open (Task 3).
2. Nothing is saved twice or halfway, and `Undo` deletes the file only when it should (Task 2).
3. Reading and Tab order follow the new layout: list, x, dates, tag number (Task 2).
4. A file still opens offline, without the dog's name if need be (Task 1).
5. The larger page still works from Proof and from an attached file, which share it (Task 1).

## Tests that change, because the design does

| Test | Now checks | Will check |
| --- | --- | --- |
| `log-page.spec.ts`, field names | `Date given`, `Clinic`, `Make it larger` | `Given`, `Clinic for all of them`, `Make the page larger` |
| `log-page.spec.ts`, "dates stay clear of the edge of their card" | From the control to its row | The same, and from the field to the card, also while typing |
| `sometimes.spec.ts`, "several vaccines from a file…" | `Date given` | `Given` |

`Back to the dog`, `Back to the file`, `Record 1`, `Remove record 1`, `Add another`, `Save 2 records`, `Share original` and `Close` keep their names, so the other tests should need no change. Any other test that fails is treated as a bug in the change.

---

### Task 1: The file

**Files:**
- Modify: `frontend/src/screens/Document.tsx`, `frontend/src/components/{Pages,Layout}.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/{attach,offline,shell}.spec.ts`

- The header is R4's: back, the file's name in 24px, then `Takumi, 2 pages`. No tab bar.
- Pages are 16px round with a thin edge, 18px apart.
- In the sheet, pages reach its edges and `Close` stays in reach while they scroll. `Share original` stays there on Proof.
- [ ] **Step 1: Write the failing tests:** the line under the name with one page and with several, offline from the saved proof, and with no name to be had. No tab bar. One filled button, also when the original doesn't load. The sheet's pages wider than those behind it.
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: open a file under its name`

---

### Task 2: The rows

**Files:**
- Modify: `frontend/src/screens/LogPage.tsx`, `frontend/src/components/Layout.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/{log-page,sometimes}.spec.ts`

- Only the markup changes. `work`, `findSaved`, `save` and `undo` stay as they are.
- The x comes right after the list in the page. After removing a row, focus still goes to `Add another`.
- [ ] **Step 1: Write the failing tests:** the new names, two rows for one vaccine told apart, dates side by side at 390px and one under the other at 200% text, the longest vaccine name, a new vaccine inside a row, and the question mark
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: show each vaccine from a page as a card`

---

### Task 3: The pinned page

**Files:**
- Modify: `frontend/src/screens/LogPage.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/log-page.spec.ts`

- [ ] **Step 1: Write the failing tests:**
  - At 390 by 844 and 375 by 667 the strip stays at the top while the rows scroll, and is at most a third of the height.
  - At 320 by 568, and at 200% text, it scrolls away.
  - Scrolling to the end of the page inside it doesn't move the form.
  - With ten rows, every field is clear of it when reached by Tab, and Shift and Tab. So are the first error and a new row.
  - A message shows at the bottom and doesn't cover it.
- [ ] **Step 2: Implement**
- [ ] **Step 3: Run all tests, then commit:** `feat: keep the page in view while logging from it`

---

### Task 4: Look at it, and hand over

- [ ] **Step 1: Look once at both finished screens** next to their drawings at 390px in both themes, and at 320px with 200% text. Fix what is wrong.
- [ ] **Step 2: Bring the branch up to date with `main`** after R4 is finished, and run all tests again
- [ ] **Step 3: Update the style guide** with what wasn't drawn: when the page is pinned, fields in a row's card, and the larger view. Remove styles that nothing uses.
- [ ] **Step 4: Write `docs/superpowers/step-r5-handover.md`:** what changed, what differs from this plan, what is left
- [ ] **Step 5: Run all tests, then commit:** `docs: hand over the new paperwork screens`
- [ ] **Step 6: Stop for the owner's check on an iPhone,** in both themes, in Safari and from the Home Screen
  - The page stays at the top while the rows scroll, and scrolls by itself under a finger without moving the form.
  - Typing a tag number and the clinic: the field is in view above the keyboard and below the page.
  - Opening and closing the date picker and the list doesn't make the page jump.
  - Dates sit well inside their fields, before, while and after choosing one. Check this in Safari on the Mac too.
  - Turned on its side, the page isn't pinned and everything can be reached.
  - `Make the page larger` opens it, a pinch zooms in, and closing it leaves the rows as they were.
  - `Share original` opens the share sheet with the file under its own name.
