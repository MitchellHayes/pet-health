# Redesign R6 handover

R6 (Proof) is built. Written on 2026-12-29. The plan is in
[plans/2026-12-29-redesign-r6-proof.md](plans/2026-12-29-redesign-r6-proof.md). Where this file and
the plan differ, this file is newer. The notes in [step-r5-handover.md](step-r5-handover.md) still
count.

## Next, in order

1. **The hand check on an iPhone,** for R2 to R6. Every browser test runs in Chromium, none in Safari.
   The lists are at the end of each plan. Most at risk here: the color at the top of the screen, and
   the rabies date with the phone's largest text.
2. **R7:** Settings.

## What changed

- Proof opens on a header in the dog's color, with the saved line, the names and the face.
- The rabies date is the largest text, straight on the page. The other vaccines are rows below it.
- **Proof has a dark mode.** The owner asked for it during this stage. `SPEC.md` and the style guide
  said it was always light. It isn't drawn: the header uses `--takumi-disc`, `--enzo-disc` or
  `--raised`.
- `DogNames.tsx` is the row of names, shared with the profile.
- `--proof-background`, `--on-takumi-faint` and `--on-enzo-faint` are new tokens.

How proof is saved, shared and worked out, and the server, were not changed.

## Changed from the plan

- The header is always there, so that the heading isn't rebuilt when the dog arrives. With no dog it
  has no color and says `Vaccine proof`.
- `Couldn't load the summary` is above the share buttons, not between them.
- The rabies date stops growing at 16% of its width, not 17%. At 17% `May 28` broke onto two lines on
  some phones with larger text.
- The face stays inside the header. In the drawings it hangs over the edge, but the owner chose this.
- On a card in light, a second-style button is white, or it would not show.

## Tests that changed

- Those in the plan, for the reasons there.
- `expectAccessible` no longer takes a list of themes. Only Proof used it, to leave out dark.
- `proof.spec.ts`, "it opens on the dog that was shown last", also waits for the proof itself, because
  the dog's name now shows before it has loaded.

No size, contrast or accessibility check was loosened. Proof is now checked in dark too.
