# Redesign R1 handover

R1 (the base of the redesign) is built. Written on 2026-12-28. The plan is in
[plans/2026-12-28-redesign-r1-base.md](plans/2026-12-28-redesign-r1-base.md). Where this file and
the plan differ, this file is newer. The notes in [step-4-handover.md](step-4-handover.md) still
count.

## Next, in order

1. **The hand check on an iPhone.** Every browser test runs in Chromium, none in Safari. The list is
   at the end of the plan.
2. **R2:** Today.

## What changed

- New colors, type and buttons on every screen. No color is written outside `tokens.css` and the dog
  drawings.
- A floating tab bar with `+` last, and messages as a pill above it.
- Forms are cards of rows: `Field` draws a row, and `Rows` is the card.
- The kind of record, the theme, and Vaccine or Med are segments.
- Questions open as a sheet. `Cancel` is last and has focus.
- `SPEC.md` points to the style guide for the look, and to the new drawings.

## Changed from the plan

- **Dates:** the native control is on top and the words are under it, which was the plan's way out.
  With the words on top, a screen reader read them as part of the field's name.
- **Lists are fully native.** So a name of about 100 characters is still cut off in a closed list, as
  before. The plan meant to fix that, but Safari has no sure way to open a list from other words.
- **Segments and dialogs** are one commit.
- **Rabies tag and clinic** now come before "Already logged for that day", because they are in the
  same card as the dates.
- **Screenshots:** the owner said not to do before and after shots. The main screens were looked at
  once in both themes at 390px, and not one by one beside their drawings. The browser tests measure
  the layout of every screen at 320px and at 200% text.

## Tests that changed

- The four in the plan: the light background, the order of the tabs, dates one under the other, and a
  repeat above its unit.
- **`expectAccessible` in `helpers.ts`,** which the plan said would stay as it is. It now makes the
  window as tall as the page. Axe measured a control at the edge of the tab bar by the part that
  showed, which depended on how long the page happened to be, and passed one behind the bar without
  measuring it. Now it measures all of them in full. `measure.ts`, which checks that everything can
  be scrolled clear of the bar on a small screen, is unchanged.
- New: dates in words, their room at every size, their distance from the edge of the card on "log
  from one page", and the order and focus of a delete question.

## Left for later stages

- Forms keep the tab bar until R4, which brings the close button. The words `Given` and
  `Delete record`, the faces on discs and the paperwork row are R4 too.
- Today has no filled main button until R2. Its overdue card is still red until then.
- The dog profile keeps its colored header until R3, and Proof its layout and page color until R6.
- A long message can lie over a form's save button until the page is scrolled to its end.
