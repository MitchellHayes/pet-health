# Redesign R6: Proof Implementation Plan

> **For agentic workers:** Implement this plan task by task, in order. Steps use checkbox (`- [ ]`) syntax for tracking. Read `docs/superpowers/step-r5-handover.md` and `docs/design/STYLE_GUIDE.md` first.

**Status:** approved by the owner on 2026-12-29. Built in one session, with a review at the end.

**Goal:** Proof opens on the dog's color, with rabies in the largest type in the app and every other vaccine below it. What it shows, and how it is saved, stays the same.

**Architecture:** Only the frontend changes: the markup in `Proof.tsx`, its styles, and the row of dog names, which moves out of `Dog.tsx` so that both screens share it. `proofStore.ts`, the loading, sharing and status code, and the server are not touched.

**Sources:** `docs/design/STYLE_GUIDE.md` for look, `SPEC.md` for data, rules, security and wording

**Drawings:** `NewProof`, `NewProofEnzo` and `NewProofUnsaved` in `mockups/redesign/`. There is no dark version.

**Before the first change:** 747 backend, 257 unit and 355 browser tests pass.

## Decided by the owner

1. **The words `Vaccine proof` leave the top of the screen,** as drawn. The dog's name becomes the heading. Screen readers still hear `Takumi, vaccine proof`, and the page's title says it too.
2. **Only the current rabies certificate matters on Proof.** Older ones are history. The server already sends only the records from the latest date, so the one certificate has the filled button. Two show only if two records have that same date, which `SPEC.md` wants shown. Then both get second-style buttons, because the guide allows one filled button a screen.
3. **Proof has a dark mode,** decided while Task 1 was being built. It replaces `Always light mode` in `SPEC.md` and the guide. It isn't drawn. The page is black, the tab bar is as on other screens, and the header is `--takumi-disc`, `--enzo-disc` or `--raised` with light text. No new colors.

## What the drawings show that conflicts, or leave out

| Drawing or guide | Today, or in the spec | In this plan |
| --- | --- | --- |
| The tab bar is `#EDF1EF`, with a white chosen tab and no ring | `--card`, with the chosen tab in `--raised` | The guide wins: the bar is `--raised`, the chosen tab `--card`. The ring stays, because the two are too much alike without it. |
| Breed and sex in `#3A2410` | `--text` | `--text`. The brown is no token. |
| Dog's name at 40px, the other dog beside it | Two segments with faces | As drawn, with the names in the same order on each page. The link is called `Switch to Enzo`, as on the profile. |
| `Not saved offline` with a warning mark | No mark | As drawn. `Saving for offline…` has no mark. |
| `Given` and `Tag number` side by side | One sentence for each record | As drawn, one pair for each record. One without a tag number says `None`. |
| One rabies record with one certificate | Several records on one day, several certificates, some missing | All stay. `No certificate attached` with `Add it` stays too. |
| No `Paperwork` button in the rows | One for each record that has a file | It stays, because the spec wants the paperwork one tap away. |
| Expired, due soon, due today, no due date, not tracked | All there | All stay, as described below. |
| No loading, error, or missing dog | All there | All stay. `Try again` for the summary becomes a second-style button. |

## Global Constraints

- All paths are relative to the repo root. Run frontend commands from `frontend/` and backend commands from `backend/`.
- "The new layout only. How it saves and what it shows stay the same." These keep their behavior, and their tests keep what they check:
  - `Saved offline` is said only after the copy was read back.
  - The saved copy shows at once, then the server's answer replaces it.
  - Each status is worked out from today's date on the phone, also in an app that stays open.
  - The summary that is shared says the same as the screen.
  - The dog shown last opens first. Switching dogs adds no step to Back.
- "List every active vaccine, including expired ones and ones with no record. Never hide a gap."
- "**Never calculate a vaccine's next due date.**"
- "Use the tokens. No new hex values, libraries, fonts or third-party requests." `--on-takumi-faint` (`#7a4a17`) and `--on-enzo-faint` (`#6a4636`) are already in the guide, and go into `tokens.css`.
- "Never loosen a size, contrast or accessibility check."
- "Fake health data only. Don't copy the drawings' data into the app or its tests."
- Dates on Proof always have their year.
- At 390px and 320px wide, at 200% text, and with the long names. In both themes.
- All backend, unit and browser tests pass before every commit. Run the three suites at the same time. The browser tests can't be split into two runs, because both would use the same ports.

## Decisions made in this plan

**The page.** In light, `--background` is white on Proof, so the page, the fade above the tab bar and the dock follow. Cards on it, such as an error or the expired session, use `--raised`, or they would be white on white. Dialogs stay as they are.

**The header**

- It reaches both edges of the column and the top of the page. It is `--takumi`, `--enzo`, or `--any-dog` for another dog.
- From the top: the saved line, the names, breed and sex. The face is 112px and hangs 14px below the names' padding, as drawn.
- The other dog's name uses `--on-takumi-faint` or `--on-enzo-faint`, and `--muted` on `--any-dog`.
- Names wrap, and the face gets smaller and then goes, by the rules the profile already has.
- With one dog there is no choice. If only the list of dogs has loaded, the header shows and the error is below it.
- With no dog known, the heading is `Vaccine proof` on the plain page. `That dog no longer exists` is plain too.
- `Try again` in the saved line is a small `--primary` button, as drawn.

**Rabies**

| State | Mark | Line above, 17px | Large |
| --- | --- | --- | --- |
| Current | Teal check | `Rabies is current until`, teal | The date, 54px |
| Due soon | Clock, teal | The same | The same |
| Due today | Clock, teal | `Rabies is due`, teal | `today`, 54px |
| Expired | Red triangle | `Rabies expired on`, red | The date, 54px, red |
| Given, no due date | Question mark | None | `Rabies has no due date`, 44px, beside the mark |
| Never given | Ring | `No rabies vaccine yet` | `Due` with the date, 44px |
| Never given, late | Ring | `No rabies vaccine yet`, red | `Was due` with the date, 44px, red |
| Never given, no date | Ring | None | `No rabies vaccine yet`, 44px, beside the mark |
| Not tracked | Ring | None | `Rabies isn't tracked`, 44px, beside the mark |

- The words, marks and which states are red are the same as today.
- The large text stops growing at 17% of its width, so a date stays on one line at 320px and at 200% text.
- The section is called `Rabies` for screen readers, as drawn. Now it is called by the dog's name.

**Other vaccines.** Rows of at least 62px straight on the page, with dividers. The status is on the right, or under the name where both don't fit.

## Review Focus

1. A dog whose proof hasn't loaded never shows another dog's vaccines under its name (Task 1).
2. An expired date never looks current: red text and mark, also when it expires while the app is open (Task 2).
3. The longest date, in large text on the smallest phone, stays on one line (Task 2).
4. The saved line is still announced when it changes, now that it is in the header (Task 1).
5. An error or the expired session can be seen on the white page (Task 1).

## Tests that change, because the design does

| Test | Now checks | Will check |
| --- | --- | --- |
| `proof.spec.ts` and `offline.spec.ts`, the `card` helper | A region with the dog's name | The region `Rabies`, and the dog's name as the page's heading |
| `proof.spec.ts`, two events on one day | `Given Oct 14, 2026. Tag: T-1` | `Given` and `Tag number` with the same values, paired by record |
| `offline.spec.ts`, tag numbers | `Tag: T-Takumi` | `T-Takumi` beside `Tag number` |
| `proof.spec.ts`, light when the phone is dark | Heading `Vaccine proof`, page `#f4f6f4`, tab bar white | Proof follows the theme. In light, page white and tab bar `--raised`. In dark, as other screens. All its accessibility checks run in both themes. |

Any other test that fails is treated as a bug in the change.

---

### Task 1: The page and its header

**Files:**
- Create: `frontend/src/components/DogNames.tsx`
- Modify: `frontend/src/screens/{Dog,Proof}.tsx`, `frontend/src/styles/{base,tokens}.css`
- Test: `frontend/e2e/{proof,offline}.spec.ts`

**Interfaces:**
- Produces: `DogNames({ dogs, shown, fallback, path, suffix, replace })`, moved from `Names` in `Dog.tsx`. `path: (id: number) => string` makes the links. `fallback: string` is the heading with no dog. `suffix?: string` is added to the page's title, and to the heading for screen readers only. `replace?: boolean` is for the links. The heading keeps its fixed `key`, so that it isn't rebuilt when the dog changes.

- [ ] **Step 1: Write the failing tests:**
  - The heading is the dog's name, and `Switch to Enzo` leads to Enzo, whose name is then the heading and has focus. Back leads to the screen before Proof.
  - With one dog there is no `Choose a dog`.
  - The header has the dog's color, and a third dog gets `--any-dog`.
  - The header starts at the top and both sides of the column.
  - With Enzo's answer held back and nothing saved, Enzo's page shows none of Takumi's vaccines.
  - In light the page is white and the tab bar `--raised`. In dark they are black and `--card`, and the header is dark too.
  - The saved line keeps its `aria-live` element from `Saving for offline…` to `Saved offline`.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run all tests, then commit:** `feat: open proof on the dog's color`

---

### Task 2: Rabies

**Files:**
- Modify: `frontend/src/screens/Proof.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/{proof,offline}.spec.ts`

- `rabiesText` in `words.ts` stays as it is.
- Under the text come `Given` and `Tag number` for each record as a `<dl>`, then the certificates and what is missing.

- [ ] **Step 1: Write the failing tests:**
  - For each state in `STATES`: the words, the mark, and whether the large text is in `--overdue-accent`.
  - The large date is 54px at 390px, and on one line there, at 320px and at 200% text, for `Sep 30, 2029` and `Nov 28, 2029`.
  - A record without a tag number says `None`.
  - One certificate has the filled button. Two have second-style buttons, and nothing else on the screen is filled except `+`.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run all tests, then commit:** `feat: show the rabies date in the largest type`

---

### Task 3: Other vaccines and the buttons below

**Files:**
- Modify: `frontend/src/screens/Proof.tsx`, `frontend/src/styles/base.css`
- Test: `frontend/e2e/proof.spec.ts`

- [ ] **Step 1: Write the failing tests:** a row is at least 62px high, the list has no card behind it, `Paperwork` still opens the file, and `Try again` for a summary that didn't load isn't filled
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement,** and remove `.rabies-card`, `.proof-dog` and any other style that nothing uses
- [ ] **Step 4: Run all tests, then commit:** `feat: list the other vaccines on the page itself`

---

### Task 4: Look at it, and hand over

- [ ] **Step 1: Take screenshots** of Takumi, Enzo, not saved, expired, no due date and two certificates at 390px, and of the long names at 320px with 200% text. Take each in both themes. Compare them with the drawings and fix what differs.
- [ ] **Step 2: Update the style guide:** the states of rabies that weren't drawn, the white page and its cards, and several certificates
- [ ] **Step 3: Write `docs/superpowers/step-r6-handover.md`:** what changed, what differs from this plan, what is left
- [ ] **Step 4: Run all tests, then commit:** `docs: hand over the new proof screen`
- [ ] **Step 5: Stop for the owner's check on an iPhone,** in both themes, in Safari and from the Home Screen
  - The color reaches the top of the screen without an odd band under the clock, also when pulling the page down.
  - In dark, the page and header are dark, and everything is easy to read.
  - In airplane mode, after closing the app: both dogs, a certificate and the summary open.
  - The rabies date can be read at arm's length, and stays on one line with the phone's largest text.
  - `Share vaccine summary` and `Save a copy to Files` open the share sheet.
