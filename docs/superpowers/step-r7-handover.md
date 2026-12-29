# Redesign R7 handover

R7 (Settings and setup) is built, and with it the redesign. Written on 2026-12-29. The plan is in
[plans/2026-12-29-redesign-r7-settings.md](plans/2026-12-29-redesign-r7-settings.md). Where this file
and the plan differ, this file is newer. The notes in [step-r6-handover.md](step-r6-handover.md) still
count.

## Next, in order

1. **The hand check on an iPhone,** for R2 to R7. Every browser test runs in Chromium, none in Safari.
   The lists are at the end of each plan. Most at risk here: the keyboard over a form that is open
   halfway down Settings.
2. **Step 5:** the calendar feed, the summary endpoint and backups. Calendar and Backups in
   `NewSettings` go below the theme.

## What changed

- Settings has one card for each dog. `Add a vaccine or med` is its last row, and the form it opens
  comes under the card.
- The edit screens for a dog, a vaccine and a med look like `Edit a record`, with no tab bar. A vaccine
  or med says whose it is, which is new. If the dogs can't be loaded, that line is left out.
- `Stop tracking` is teal text under `Save`.
- Setup has no tab bar. `Add a dog` can be closed if there is a dog, or if that can't be told.
- `FORMS` in `Layout.tsx` lists every form that has a screen of its own. It was `RECORD_FORMS`.
- `.row-card` is a card whose rows reach its edges.

Saving, drafts, lost answers, signing in and the server were not changed.

## Changed from the plan

- The parts of the theme are as wide as their words need, or `Same as phone` broke onto two lines.

## Tests that changed

- None that was there before. The one in the plan, "a repeat and its unit have a row each in a card",
  passes as it is, though the form it measures is no longer in a card.
- `add.spec.ts`, "a refused shot after a lost one of another vaccine is simply not saved", failed once
  in a full run. It passed 12 times out of 12 alone, and in every full run since. It answers the save
  as soon as the address has changed, which may be before the form has gone. That would explain it, but
  isn't proven, and the test was left as it is.

No size, contrast or accessibility check was changed.
