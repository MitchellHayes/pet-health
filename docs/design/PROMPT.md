# Prompt for building the redesign and later phases

Copy the block below into a new Claude Code session at the top of the repo. Change the last line to the stage you want. Do one stage a session.

```text
You are working on Pet Health, a self-hosted PWA that two people use to track health records for two dogs.

Read these first, in this order:
1. SPEC.md: what the app does. It wins on data, rules, security and wording.
2. docs/design/STYLE_GUIDE.md: how it looks. It wins on look.
3. The newest file named docs/superpowers/step-*-handover.md, and any older one it refers to.
4. docs/design/PROMPT.md: find your stage under "Stages".
5. The drawings your stage names, in mockups/redesign/. Read them as source.

Then write a short plan in docs/superpowers/plans/, in the style of the plans there. List anything in the drawings that the app can't do yet, or that conflicts with the spec. Stop and wait for my OK before you write code.

Rules:
- Restyle, don't rewrite. Keep the saving, undo, draft, sign-in and offline behavior exactly as it is unless the stage says to change it.
- Everything the app can do today must still be possible. If a drawing leaves something out, keep it and style it to match.
- Never calculate a vaccine's next due date. The drawings show printed dates.
- Use the tokens. No new hex values, libraries, fonts or third-party requests.
- Fake health data only. Don't copy the drawings' data into the app or its tests.
- Build both themes and check them at 390px and 320px wide, at 200% text, and with the long names in the tests.
- Change a test only if the design changed what it checks, and say which ones and why. Never loosen a size, contrast or accessibility check.
- All backend, unit and browser tests pass before every commit.

When you are done:
- Take a screenshot of each changed screen in both themes, look at it next to its drawing, and fix what differs.
- Update the style guide if you added or changed a part.
- Write a handover like the ones there: what changed, what differs from the plan, what is left.
- Tell me what to check by hand on an iPhone, then stop.

Stage: R1
```

## Stages

### The redesign

Finish the step 4 iPhone check first, so that old bugs and new ones don't get mixed up. Stop for review after each stage.

| Stage | Build | Drawings |
| --- | --- | --- |
| **R1. Base** | Tokens, type, buttons, form rows, segments, tab bar, messages and dialogs. Every screen will change a little, and none may break. Update `SPEC.md`: its Look section should point to the style guide, and its Screens table to the new drawings. | `StyleGuide`, `NewDelete` |
| **R2. Today** | The new headline from the server, the ruler, the list, the dog tiles and the unfinished record | `NewToday`, `NewTodayCalm` |
| **R3. Dog profile** | Coverage bars, weight chart, history by day, other paperwork | `NewDog`, `NewEnzo` |
| **R4. Forms** | Vaccine, med, visit, weight, attaching files, editing and deleting | `NewAdd`, `NewAddPaper`, `NewEdit`, `NewDelete` |
| **R5. Paperwork** | The viewer, and logging vaccines from one page with the page pinned | `NewFile`, `NewLogPage` |
| **R6. Proof** | The new layout only. How it saves and what it shows stay the same. The expired and date needed states aren't drawn: follow the guide. | `NewProof`, `NewProofEnzo`, `NewProofUnsaved` |
| **R7. Settings** | Settings, its edit screens and first-run setup. Leave out Calendar and Backups until step 5. Setup isn't drawn: follow the guide. | `NewSettings` |

**Check in R1 and R5:** when logging vaccines from one page, the calendar icons were pressed against the right edge of the date fields at 390px wide in Chrome. Make sure the new rows fix it, in Safari too.

### After the redesign

These keep the numbers in `SPEC.md`.

| Stage | Build | Design notes |
| --- | --- | --- |
| **Step 5** | Calendar feed, summary endpoint and backups | Add Calendar and Backups to Settings, as in `NewSettings`. Making a new link asks first, because it stops the old one. A backup over 48 hours old shows the red mark and says when the last good one was. |
| **Step 6** | Ansible role, service and first deploy | **On hold until I ask for it.** No screens. |
| **Phase 2** | Labs and lab charts | `Labs` and `LabTrend` in `mockups/` show the content. Draw them again in the new style, and show me before building. |
| **Phase 3** | Home Assistant integration | Outside this app. Fi data never comes in here. |
| **Phase 4** | Filling in forms from a PDF | Builds on `NewLogPage`. Each value it found is marked as unchecked until someone confirms it. Nothing saves by itself, and a missing due date stays empty. |
