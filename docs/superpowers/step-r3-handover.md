# Redesign R3 handover

R3 (dog profile) is built. Written on 2026-12-28. The plan is in
[plans/2026-12-28-redesign-r3-dog.md](plans/2026-12-28-redesign-r3-dog.md). Where this file and the
plan differ, this file is newer. The notes in [step-r2-handover.md](step-r2-handover.md) still count.

## Next, in order

1. **The hand check on an iPhone,** for R2 and R3. Every browser test runs in Chromium, none in
   Safari. The lists are at the end of each plan.
2. **R4:** the forms.

## What changed

- `Dog.tsx` holds the names and loads the data. Each section is a file in `screens/dog/`.
- `Vaccines.tsx` puts late vaccines first, then those without a date, then the soonest to run out.
  Each has the time left in words and as a bar, from `words.ts`.
- `useMarkGiven.ts` holds the code behind `Mark given` and `Undo`, moved out of `Today.tsx`. With
  `isPart` it logs one dog of a shared med.
- `history.ts` groups records by day, and says the clinic and who added them once if they agree.
- `+` in the tab bar on a dog's page opens the form with that dog chosen. `Add record` is gone.

The server and the API were not changed. Nor were Undo, the double-tap guard or drafts.

## Changed from the plan

- **The vaccine bars** show only the time left: they start today, and a full one is a year or more.
  The drawn ones ran from dose to due date on one shared scale. The owner found that they said
  little, and chose this instead. `coverage.ts` and `CoverageBar.tsx` are gone again.
- **Weights from only one day** have no chart, only the date beside the weight. A dot alone in an
  empty space said nothing.
- **`--chart-fill` stays,** because the `Already logged` note on the forms uses it. It can go in R4.
- **There is one more commit** than planned: moving the code behind `Mark given` is on its own.

## Tests that changed

- Those in the plan, for the reasons there.
- `dog.spec.ts`, the chart: with one weight it now expects the date and no chart. The plan kept the
  chart there.
- `dog.spec.ts`, `settings.spec.ts` and `words.test.ts`: the time left, the new order and the new bar.
- `sometimes.spec.ts`: the new words for a vaccine with no record.
- **`proof.spec.ts`, "the summary is shared, or downloaded",** which failed now and then in R2 with
  no cause found. When a new offline copy is saved, the Share button is disabled for about a
  millisecond, and a click in that moment is lost. The app does that on purpose. The test now waits
  until loading is done.

## Good to know

- `1dcd3e0` was committed with one browser test failing: that same Proof test. `d731c63` has the fix.
- A file is listed under other paperwork only after its record was deleted and the file kept. An
  upload that was never attached isn't listed.

## Left for later stages

- The forms these rows open are R4, the paperwork viewer R5 and Proof R6. Proof keeps its colored
  header until then.
