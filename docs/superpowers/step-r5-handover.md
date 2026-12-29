# Redesign R5 handover

R5 (paperwork) is built. Written on 2026-12-28. The plan is in
[plans/2026-12-28-redesign-r5-paperwork.md](plans/2026-12-28-redesign-r5-paperwork.md). Where this
file and the plan differ, this file is newer. The notes in
[step-r4-handover.md](step-r4-handover.md) still count.

## Next, in order

1. **The hand check on an iPhone,** for R2 to R5. Every browser test runs in Chromium, none in Safari.
   The lists are at the end of each plan. Most at risk here: the pinned page with the keyboard open,
   and pinch zoom in the larger view.
2. **R6:** Proof.

## What changed

- A file opens under its name, with its dog and number of pages, and no tab bar. The dog's name comes
  from `/today`, or offline from the saved proof.
- Pages in the larger view fill the width of the sheet, also from Proof and from an attached file.
- Logging from one page: each vaccine is a card, and the page is pinned above them. Whether it is
  pinned is worked out in `base.css` from the screen's height in `rem`, not by a media query.
- `PAPERWORK` in `Layout.tsx` lists both screens. Messages stay at the bottom there.
- `forms/pending.ts` is gone. It kept `+` from being used during a save, and no screen that saves a
  record shows `+` any more. So are the `.screen-title` styles.

Saving all or nothing, Undo, drafts, lost answers and the server were not changed.

## Changed from the plan

- The list of vaccines is a small component in `LogPage.tsx`, not a `Field`, because it is the card's
  heading and its label is only spoken.
- The dates are one under the other at 320px, and when one of them has an error.
- The outer 12px at each side of a field in a card don't take taps.
- A focused field stops 40px below the pinned page, so that its label shows too.

## Tests that changed

- Those in the plan, for the reasons there.
- `sometimes.spec.ts`, "two certificates and a missing one", which wasn't in the plan. It failed once:
  Tab passed over a control, by the look of it `Save a copy to Files`. Most likely that is what R3
  found for the Share button: when a new offline copy is saved, the button is disabled for a moment.
  The test now waits for `Saved offline` first. The failure couldn't be repeated, so this isn't proven.

No size, contrast or accessibility check was changed.
