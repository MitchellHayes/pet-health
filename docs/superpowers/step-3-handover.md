# Step 3 handover

Step 3 (Today, dog profile, Add, setup and settings) is built and reviewed. Written on
2026-12-28, when work moved to another computer. The plan is in
[plans/2026-12-28-step-3-screens.md](plans/2026-12-28-step-3-screens.md). Where this file
and the plan differ, this file is newer.

## Next, in order

1. **Hand check on a phone, by the owner:** add a vaccine in under a minute, mark a med given and
   undo it, and look at each screen in light and dark. Look closely at date fields, lists, focus and
   the phone's larger text setting: every browser test runs in Chromium, none in Safari.
2. **Two questions for the owner:**
   - "Everyone is up to date" shows even when a dog has nothing tracked, or a vaccine has no
     record and isn't due soon. Should it say less?
   - Reloading the page empties a half-filled form, as the plan asks. Phones may reload an app after
     switching away. Is that acceptable?
3. **A small task before step 4:** a check on the server, so two phones saving in the same instant
   can't log a dose, or add a dog or item, twice. Idea: `POST /care-events` takes the ids the phone
   has seen for that day and answers 409 if there are others; adding a dog or item checks the name in
   the same transaction. Tidy up at the same time: `mayHaveHappened` belongs in `api.ts`, there are
   two functions called `reloadShown`, `pending.ts` and `Today.tsx` each have a small watcher store,
   and `useDraft` returns a `restored` that only tests read.
4. **Step 4:** uploads, vaccine proof and offline.

## Notes for step 4 and later

- A Content-Security-Policy must allow the inline theme script in `index.html`.
- The service worker must always pass `/api/sign-in` to the network.
- Set upload size limits per route. An app-level limit answers outside the access middleware.
- A missing root file such as `/sw.js` returns the page.
- Step 6 is on hold until asked for. A release must set `FRONTEND_DIR`, and `DATA_DIR` must be 0700,
  because `app.db` is created 0644.
- Records added in dev mode say "Added by dev". Correct that if they move to the real server.

## Changed from the plan

- The app says "vaccine". Stored values, API fields and URLs keep `shot`, which avoids a migration.
- Adding a vaccine or med also asks when it was last given, and saves that as its first record in
  the same transaction. With nothing logged, the words are "No record yet", and it isn't current.
- "Needs a due date" leads with `Add due date` on the existing record. `Log it` alone led people to
  record a dose that never happened. A finished one-time med says how to stop tracking it.
- `GET /api/today` says whether each item was given today. Such a row shows "Given today" instead of
  `Mark given`, because a due date that moved can't show it for daily and weekly meds.
- After a save with no clear answer, the app looks at the server before saying what happened. That
  state is kept with the typing it belongs to.
- A dog, or an item of the same kind for one dog, can't be added under a name already in the list.
- Every edit reads the record again right before saving and changes only what was edited. A repeat's
  number and unit count as one edit, and so do a birth date and "is a guess".
- Picking another med clears an edited next due date. Switching dog clears next due, tag and lot.
- `+` always opens a fresh form, and waits while a save is under way.
- Forms in Settings also keep their typing through sign-in, as the spec says.
- Colors use CSS `light-dark()`, which needs iOS 17.5 or newer.
- Browser tests run on two workers, each with its own server and database, without recording.

## Accepted limits

- If both people change the same field, the last save wins without notice. A change that lands
  between an edit's read and its save can also be overwritten.
- Correcting a med's date given leaves its next due date alone.
- `Mark given` is still offered days after a monthly dose, with Undo.
- Renaming an item to a name already in use is allowed.
- A dog can't be deleted in the app, only through the API.
- The tab bar and Back leave a half-typed form without asking. `Done` in setup asks.
- A name of about 100 characters is cut off in the closed vaccine and medicine lists.
- History leaves out weights, which are under "All weights".

## Small things left

- The expired-session notice stays after signing in from another tab. Its button still works.
- An abandoned sign-in restores the form however much later. Expiring it after a day would be safer.
- After midnight, typing before `+` has reloaded keeps yesterday's date, visible on the form.
- If the other person deletes a record being edited, the typing is lost.
- A long message gives no sign that it scrolls.
- The weight chart's gridlines are at round numbers, not the mockup's.
- A broken text character shows technical wording. Forms can't normally send one.
- No test covers a failed read before a first add.
