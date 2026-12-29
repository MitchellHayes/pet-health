# Notes

What the code, `SPEC.md` and `docs/design/STYLE_GUIDE.md` don't say. Keep it short and true: when a stage changes something here, change or remove the line. How each stage was built is in the git history.

## Where things stand

- Steps 1 to 4 and the redesign (R1 to R7) are built. The owner checked them on an iPhone by 2026-12-29.
- Step 5 is built: `GET /api/summary`, with no screens.
- R8 is built: less on Today, the profile and Settings, and the full history. It still needs a check on an iPhone.
- R9 is built: any number of dogs and cats. The owner hasn't reviewed it yet, and it needs a check on an iPhone.
- **Next:** phase 2, labs. Step 6 is on hold until asked for. The stages are in [design/PROMPT.md](design/PROMPT.md).
- Every browser test runs in Chromium, none in Safari. New screens need a check by hand on an iPhone.

## For step 6 and the real server

- Proxmox backs up the whole LXC, and the app makes no backups. The owner chose this on 2026-12-29. Until step 6, nothing here backs up the development data.
- A release must set `FRONTEND_DIR`. `DATA_DIR` must be 0700, because `app.db` is created 0644.
- A Content-Security-Policy must allow the inline theme script in `index.html`, `blob:` images and the service worker.
- `sw.js`, the manifest and the icons sit behind Cloudflare Access. Whether an iPhone gets the icon and manifest there can only be seen on the real address. If not, let those files through.
- The server needs about 600 MB for one very large photo. One file is processed at a time.
- Records added in dev mode say "Added by dev". Correct that if they move to the real server.
- There is no calendar feed. The owner chose reminders from Home Assistant on 2026-12-29. The `calendar_feed` table and the check on `/calendar/` are left from step 1. With no secret in the table, every such address answers 404.

## Rules that are easy to break

- Raise the version in `middleware.py` and `version.ts` together with any change to the API that an older app would misread. Without that, an old app still open on a phone shows an empty screen.
- Never join meds across species, on the server or in the app: one tap logs all of a row.
- Set upload size limits per route. An app-level limit answers outside the access middleware.
- The service worker must always pass `/api/sign-in` to the network. A new path of the server's has to be added in `sw.ts` as well as in `frontend.py`.
- `headline` in `GET /today` stays a string, so that a phone with an older version open keeps working.
- `FORMS` and `PAPERWORK` in `Layout.tsx` list the screens without a tab bar.
- Colors use CSS `light-dark()`, which needs iOS 17.5 or newer.

## Choices that can look like mistakes

**Records**

- The app says "vaccine". Stored values, API fields and URLs keep `shot`, which avoids a migration.
- Adding a vaccine or med also asks when it was last given, and saves that as its first record in the same transaction. With nothing logged it says "No record yet", and it isn't current.
- "Needs a due date" leads with `Add due date` on the existing record. `Log it` alone led people to record a dose that never happened.
- A pet, or an item of the same kind for one pet, can't be added under a name already in the list. Renaming to one is allowed.
- `POST /api/care-events` takes `seen_ids`, the records shown for that day, and answers 409 if there are others. Without it, it checks nothing.
- Every edit reads the record again right before saving and changes only what was edited. A repeat's number and unit count as one edit, and so do a birth date and "is a guess".
- After a save with no clear answer, the app looks at the server before saying what happened.
- "Everyone is up to date" needs every pet to have vaccines, all of them given and current. Otherwise, with nothing due, it is "Nothing is due soon".
- A file is listed under other paperwork only after its record was deleted and the file kept.
- A vaccine or med with nothing logged is deleted without stopping it first, because no record goes with it.
- The question about setup in `App.tsx` reads the archive only after `/pets` has answered with none. Reading both at once led to setup right after a pet was restored.
- A pet has a `species`, not a `kind`, because a care item has a `kind`.
- The constraints `ck_dogs_sex` and `fk_..._dogs` keep their names from when there were only dogs. SQLite can only rename one by rebuilding its table, which could let deleted ids be used again.
- `olderProof.ts` reads proof that a phone saved when there were only dogs, and `App.tsx` and `petIn` know the old addresses. The first can go once every phone has saved proof again.

**Screens**

- The faces of Takumi, Enzo, Mozzie and Aston are an easter egg. Don't add a way to pick them, or anything that mentions them.
- A new pet's color isn't kept as typed until it is picked, so that the name can still suggest one. After a save without an answer it is, or the next try would not know its own pet again.
- A row of faces scrolls to what has focus itself, because browsers don't always. Only for the keyboard: a tap must not move what is under it.
- The vaccine bars show only the time left: they start today, and a full one is a year or more. The owner chose this over the drawn ones.
- Weights from only one day have no chart. The chart's gridlines are at round numbers, not the drawing's.
- Proof has a dark mode, and the face stays inside its header. The owner asked for both. The rabies date stops growing at 16% of the screen's width, or `May 28` breaks onto two lines on some phones.
- A date's native control is on top with the words under it. The other way round, a screen reader reads the words as part of the field's name.
- Messages on a form are above the title. Below Close, one would cover the kinds of record.
- `Not saved offline since` with a date means that the phone is full but has an older copy.
- `useOnline` says no only after a second request got no answer too.
- After signing in again, Close leads to Today, also for a form opened from a pet's page.
- What is open in the full history is in the state of that step in the browser's history, and a link to a record or file carries it, so that coming back finds the same place. The link used last is remembered to scroll to it, because the browser scrolls before the list has loaded.

## Accepted limits

- If both people change the same field, the last save wins without notice. A change that lands between an edit's read and its save can also be overwritten.
- Correcting a med's date given leaves its next due date alone.
- `Mark given` is still offered days after a monthly dose, with Undo.
- Deleting a pet, or a vaccine or med with its records, can't be undone. Until the Proxmox backups of step 6 there is no copy to go back to.
- An archived pet's proof and records still open at their old addresses. Its page and history say that the pet no longer exists.
- The tab bar and Back leave a half-typed form without asking. `Done` in setup asks.
- A name of about 100 characters is cut off in the closed vaccine and medicine lists.
- History leaves out weights, which are under "All weights". So do its numbers.
- Undo and `Try again` in a message are still offered offline. They say that it didn't work.
- Proof saves again each time the app is opened or something is saved. Paperwork already on the phone is copied, not downloaded.
- If the other person changes a record while a phone is saving proof, the summary in that copy can be newer than its list. The next save puts it right.
- A photo or PDF still uploading when the app closes has to be picked again.
- The Share button is disabled for about a millisecond when a new offline copy is saved. A tap in that moment is lost.

## Known small problems

- The expired-session notice stays after signing in from another tab. Its button still works.
- After midnight, typing before `+` has reloaded keeps yesterday's date, visible on the form.
- If the other person deletes a record being edited, the typing is lost.
- A long message gives no sign that it scrolls.
- A broken text character shows technical wording. Forms can't normally send one.
- If a save is refused in the split second in which its form closes, no message says so. Tests wait until the form has gone.
- No test covers a failed read before a first add.
