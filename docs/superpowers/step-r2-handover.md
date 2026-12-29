# Redesign R2 handover

R2 (Today) is built. Written on 2026-12-28. The plan is in
[plans/2026-12-28-redesign-r2-today.md](plans/2026-12-28-redesign-r2-today.md). Where this file and
the plan differ, this file is newer. The notes in [step-r1-handover.md](step-r1-handover.md) still
count.

## Next, in order

1. **The hand check on an iPhone.** Every browser test runs in Chromium, none in Safari. The list is
   at the end of the plan.
2. **R3:** the dog profile.

## What changed

- `today.py` writes the headline, the part of it to color, and the line under it. `GET /today` also
  sends the status of each dog's vaccines. `headline` is still a string, so a phone with the old
  version open keeps working.
- One late thing is the headline, with the main button. Several are rows with a button each.
- The next 30 days have a ruler (`Ruler.tsx`) and a list. A row for one dog that isn't due yet, and
  isn't a repeating med, is itself the link to its form.
- The dogs are tiles at the end (`VaccineBar.tsx`). The ring, the red card and the all-clear card
  are gone.
- The unfinished record is a slim row, and `Discard` is an x with that name.
- The Settings icon is the drawn one.

Saving, Undo, the double-tap guard and drafts were not changed.

## Changed from the plan

- **Late and also given today** can't happen: the server refuses a next date that isn't after the
  dose. The plan had a row for it, which was taken out.
- **`--faint`** was added too, for the ruler's ticks.
- **Late rows** read `Takumi, overdue by 6 days`, in the same form as the other rows. Before, it was
  `Overdue by 6 days` on its own.

## Tests that changed

- Those in the plan, except that `add.spec.ts` needed no change.
- **`everywhere.spec.ts`, "Add, opened from the tab bar",** which wasn't in the plan. It failed now
  and then, because it began pressing Tab before the dog's files had loaded. It now waits for them, as
  the other Add tests do, so it checks one more button.
- `proof.spec.ts`, "the summary is shared, or downloaded", timed out once in a full run, waiting for
  the download. It then passed 15 times in a row and in every later full run. The cause wasn't found,
  and nothing there was changed.

## Left for later stages

- The dog profile still says `Overdue 6 days` (R3).
- The forms that Today opens are R4.
