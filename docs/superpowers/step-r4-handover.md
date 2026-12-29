# Redesign R4 handover

R4 (the forms) is built. Written on 2026-12-28. The plan is in
[plans/2026-12-28-redesign-r4-forms.md](plans/2026-12-28-redesign-r4-forms.md). Where this file and
the plan differ, this file is newer. The notes in [step-r3-handover.md](step-r3-handover.md) still
count.

## Next, in order

1. **The hand check on an iPhone,** for R2, R3 and R4. Every browser test runs in Chromium, none in
   Safari. The lists are at the end of each plan.
2. **R5:** paperwork. It is being built in a worktree of its own, from the commit that added its plan.
   It is brought up to date with `main` and tested again before it goes in.

## What changed

- The forms for one record have no tab bar. `FormHeader.tsx` is their top: a title and Close for a
  new record, a back button and `Added by` for a saved one. `RECORD_FORMS` in `Layout.tsx` lists them.
- Close goes back to the dog's page if the form was opened there, otherwise to Today. The link that
  opens the form says so in its `state`, from `openedFrom.ts`.
- The dog is chosen by its face. With one dog there is no choice.
- A weight is typed in large type, with the last one under it.
- Paperwork is one card in every state. `Add the paperwork` replaces `Attach a photo or PDF`.
- `Date given` is now `Given`, and `Delete` on a record is `Delete record`.
- `--choice-outline`, `--chart-fill` and the three `--attach` tokens are gone. `--takumi-disc` and
  `--enzo-disc` are new.

Saving, Undo, drafts, signing in again and the server were not changed.

## Changed from the plan

- **Messages on a form** are above the title, not below Close. They take room of their own there and
  stay in view while the page scrolls. Floating below Close, one would have covered the kinds of
  record with the page at its top, where it can't be scrolled clear.
- **After signing in again, Close leads to Today,** also for a form opened from a dog's page. The
  `state` of the link doesn't survive leaving for the sign-in page. It does survive a reload.
- **The x on an attached file** is beside `View` and not halfway up the card. With a long name it was
  otherwise above `View`, though Tab reaches it after.
- **`Choose another file`,** after a failed upload, has no second line.

## Tests that changed

- Those in the plan, for the reasons there.
- `dog.spec.ts`, the header: `+` on the form itself is gone, so it closes the form and opens another
  from Today.
- `dog.spec.ts`, "a save that fails while Dogs is opening is still told": it leaves the form first,
  because the `Dogs` tab isn't on it.

No size, contrast or accessibility check was changed.

## Left for later stages

- `.screen-title` in `base.css` and `forms/pending.ts` are still used by the paperwork screens. R5
  removes what nothing uses after it.
- The forms in Settings and setup keep the tab bar until R7.
