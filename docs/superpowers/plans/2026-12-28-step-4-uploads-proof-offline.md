# Step 4: Uploads, Vaccine Proof and Offline Implementation Plan

> **For agentic workers:** Implement this plan task by task, in order. Steps use checkbox (`- [ ]`) syntax for tracking. Read `docs/superpowers/step-3-handover.md` first: it lists where the app differs from the step 3 plan.

**Goal:** At a front desk with no signal, either person can open the app and show rabies proof, the paperwork behind it, and every other vaccine with its dates.

**Architecture:** The server checks each upload, keeps the original untouched and makes a JPEG of every page. The phone shows those JPEGs, so paperwork looks the same everywhere and works offline. The page itself saves each dog's proof in Cache Storage and reads it back before calling it saved. A small service worker does one thing only: open the app with no connection.

**Tech Stack:** As before, plus `pillow`, `pillow-heif`, `pypdfium2` and `fpdf2` on the server. No new frontend packages, and no Workbox.

**Spec:** `SPEC.md`, mainly "Uploads", "Vaccine proof", "Offline", "Access" and "Done when"

**Mockups:** `Certificate` for proof, `Add` for the attach button, `Takumi` for the "Vaccine proof" tile. Proof is always light, so ignore `CertificateDark`.

## Decided by the owner

1. **Deleting a record asks what to do with its paperwork:** delete both, or keep the paperwork.
2. **After a restart, the app opens on Today and offers `Continue`** if a form was left half filled in the last day.
3. **Dog photos wait** for a later step.
4. **One file can belong to several records,** and several vaccines can be logged at once from one file. A vet's vaccine history lists many on one page. Decided on 2026-12-28, after task 1.

## Global Constraints

- All paths are relative to the repo root. Run frontend commands from `frontend/` and backend commands from `backend/`.
- "Accept PDF, JPEG, PNG and HEIC, up to 25 MB. Check the file's contents, not its extension." "Keep the original file untouched."
- "List every active vaccine, including expired ones and ones with no record. Never hide a gap."
- "If a vaccine's latest date has more than one event, show them all, on the screen and in the summary PDF."
- "Leave out notes, meds, weights and home address." The proof also leaves out clinics and who added a record.
- "Work out each vaccine's status from today's date on the phone, so an old saved copy never shows an expired vaccine as current."
- "Say 'Saved offline' only after reading the saved copy back."
- "Offline is read-only. Disable saving and say why. No sync queue."
- **Never calculate a vaccine's next due date.** The phone may only compare a printed date with today.
- The app says "vaccine". Stored values and API fields keep `shot`.
- The accessibility, size and wording rules from step 3 apply to every new screen. Fake health data only, in tests too.
- Work directly on `main`. All backend, unit and browser tests pass before every commit.

## Decisions made in this plan

- **Page images, not embedded PDFs.** An embedded PDF on an iPhone can show only its first page, and opening one in a new tab leaves the installed app. The original stays one tap away through the share sheet.
- **The upload is the raw request body,** with the dog and file name in the address. The size limit can then be enforced as bytes arrive, inside the access check, with no multipart parser.
- **A file uploads as soon as it is picked,** so saving stays fast and a reload doesn't lose it. The draft keeps the document's id.
- **Uploads never attached to a record are deleted after two days.** Drafts last one day. The check runs at each upload, because nothing runs on a schedule until step 5.
- **Kept paperwork is listed on the dog's profile,** under `Other paperwork`, where it can be viewed or deleted. Otherwise nobody could find it again.
- **Replacing or removing a file deletes the old one,** once the form is saved. Undo right after saving deletes the record and its new file without asking.
- **A shared file is deleted only once nothing uses it.** Kept paperwork is deleted only when someone asks, even if it was attached to a record again since.
- **Several vaccines are saved all together or not at all,** in one request, so a lost connection can't leave half a page logged. Each due date is typed in from the paperwork. Reading them from the file is phase 4.
- **Attachments go on vaccines, meds and visits,** one per record. Several pages belong in one PDF, which the iPhone's scanner makes.
- **At most 10 pages get images.** Beyond that the viewer says `Showing 10 of 14 pages` and offers the original.
- **The proof answer includes the time zone,** so the phone's "today" matches the server's even while travelling.
- **The service worker never handles `/api`.** Saved proof is read by the page itself, so there is one place that decides what is current.

**Not in this step:** dog photos, calendar, summary endpoint and backups (5), a Content-Security-Policy, the Ansible role and deployment (6).

## Review Focus

1. A vaccine expires while the phone is offline: proof says `Expired`, not `Until` (Tasks 4 and 7).
2. The connection drops halfway through saving proof: yesterday's complete copy is still there, never half of today's (Task 7).
3. The session has expired at the front desk: proof still opens from the saved copy, with "Sign in again" as an extra, not a wall (Task 7).
4. A file named `rabies.pdf` that is really HTML is refused, and nothing uploaded is ever served as a web page (Tasks 1 and 2).
5. Attaching one dog's paperwork to the other dog's record is refused (Task 2).
6. Paperwork the owner chose to keep is never cleaned up as a leftover (Task 2).
7. A new version of the app installs without losing what is being typed (Task 8).

## File Structure

```
backend/src/pet_health/
  documents.py             checks, stores, renders and deletes files
  summary.py               the one-page summary PDF
  fonts/                   Figtree Regular and Bold as TTF, with the license
  api/documents.py         upload, original, page images, delete
  api/proof.py             vaccine-proof and vaccine-summary.pdf
  migrations/versions/0002_document_pages.py
shared/status-cases.json   one table of status cases, read by both test suites
frontend/
  sw.ts  sw-plugin.ts      the service worker, and the build step that lists its files
  public/                  manifest and icons
  src/status.ts            a status from a due date and today
  src/proofStore.ts        saves, checks and reads each dog's proof
  src/online.ts            whether the server can be reached
  src/components/Attach.tsx
  src/screens/{Proof,Document}.tsx
```

---

### Task 1: Check, store and render files

**Files:**
- Create: `backend/src/pet_health/documents.py`, `backend/src/pet_health/migrations/versions/0002_document_pages.py`
- Modify: `backend/src/pet_health/models.py`, `backend/pyproject.toml`, `backend/requirements.lock`
- Test: `backend/tests/test_documents.py`

**Interfaces:**
- `Document` gains `pages: int`, the real number of pages, `images: int`, how many have a JPEG, and `kept: bool`, true once the owner has kept it after deleting its record. The migration adds the columns in place, with no table rebuild, so ids are never reused.
- `store(source: Path, data_dir: Path) -> Stored`, with `stored_name`, `mime_type`, `size`, `sha256`, `pages` and `images`. Raises `BadFile(message)`.
- `remove(data_dir: Path, stored_name: str) -> None`. A missing file is fine.

**Behavior**
- Files live in `uploads/<random>/`: `original` with no extension, and `1.jpg`, `2.jpg` and so on. A temporary folder is renamed into place once everything in it is written.
- The type comes from the contents. The file must also open: a PDF needs at least one page, and an image must decode fully.
- Page images are at most 2000px on the long side, turned the way the photo was taken, with location and other metadata left out.
- One file is processed at a time, behind a lock. PDFium isn't thread-safe, and the server has 1 GB of memory: a 12-megapixel photo and a PDF together peaked at about 560 MB in a trial.
- Images over 60 megapixels are refused before they are decoded.

| Problem | Message |
| --- | --- |
| Another type, or contents that don't open | `Use a PDF, JPEG, PNG or HEIC file` |
| PDF with a password | `This PDF is locked. Save a copy without a password and try again.` |
| Over 60 megapixels | `This picture is too large. Try a smaller one.` |

- [ ] **Step 1: Write the failing tests.** Make every sample file in the test itself.
  - Each of the four types is stored, and its original has the same bytes and `sha256`.
  - HTML, SVG, GIF, an empty file and a cut-off JPEG are refused, whatever the name says.
  - A 14-page PDF has `pages` 14 and `images` 10.
  - A sideways photo comes out upright, and its JPEG has no GPS data.
  - A refused file leaves nothing in `uploads/`.
  - The migration keeps existing rows and the id counter.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement, and pin the new packages in the lock file**
- [ ] **Step 4: Run all tests, then commit:** `feat: check and store uploaded files`

---

### Task 2: Upload, link and delete

**Files:**
- Create: `backend/src/pet_health/api/documents.py`
- Create: `backend/src/pet_health/paperwork.py`, the rules for linking and deleting
- Modify: `backend/src/pet_health/models.py`, `backend/src/pet_health/api/{__init__,common,care_events,care_items,visits,dogs}.py`, `frontend/src/forms/{EventForm,VisitForm}.tsx`, whose edits must send `document_id` back
- Test: `backend/tests/test_api_documents.py`, and the existing event, visit and dog tests

**Interfaces:**

| Request | Answer |
| --- | --- |
| `POST /api/documents?dog_id=1&name=rabies.pdf`, raw body | 201 `{id, dog_id, original_name, mime_type, size, sha256, pages, images, kept, uses, created_at}`. `uses` is how many records have it. |
| `GET /api/documents/{id}` | the same |
| `GET /api/documents/{id}/file` | the original, under its original name |
| `GET /api/documents/{id}/pages/{n}` | the JPEG of page `n` |
| `GET /api/documents?dog_id=1` | those that a record uses or the owner kept, newest first |
| `DELETE /api/documents/{id}` | 204, and records that used it have none |
| `DELETE /api/care-events/{id}?paperwork=delete`, and the same for visits | 204, and its document is deleted too, unless another record uses it |
| `POST /api/care-events/batch`, `{events: [...]}` | 201 with the new events. All are saved, or none. |

- Events and visits accept `document_id`, in `POST` and `PUT`. Event and visit answers also include `document`, the row above or null.

**Rules**
- Over 25 MB is a 413 with `Files can be up to 25 MB`, from `Content-Length` when it is honest and from counting bytes when it isn't.
- A document must belong to the record's dog: otherwise 422 on `document_id` with `That file belongs to another dog`.
- Deleting the last record that uses a document keeps it and marks it `kept`, unless `paperwork=delete` is sent. Keeping is the default, so a request that leaves it out loses nothing.
- Giving a record another file, or none, deletes the old document, unless the owner had kept it. No document is ever deleted this way while another record uses it. Files go only after the transaction commits, so a failure can leave a stray file but never a missing one.
- A batch holds 1 to 50 events, each checked like a single one. A field error names the event by its place in the list. The same vaccine may be there twice, on different days.
- Each upload also deletes documents over two days old that nothing uses and nobody kept, and folders in `uploads/` that old with no row.
- Deleting a dog first deletes its leftover uploads. Kept paperwork blocks it, with `This dog still has paperwork. Delete that first.`
- Files are sent with `X-Content-Type-Options: nosniff` and the stored type, never one from the request. Names with quotes, line breaks or non-English letters are safe in the header.

- [ ] **Step 1: Write the failing tests.** Every row and rule above, plus:
  - 25 MB exactly passes and one byte more fails, with and without a `Content-Length`.
  - No JWT, a wrong `Origin` and the Home Assistant token are all refused. Answers carry `private, no-store`.
  - Page 0, a page with no image and an unknown id are 404.
  - If the database refuses the row, its files are gone.
  - A document linked while the clean-up runs is kept, and so is one the owner kept, however old.
  - Deleting a record with, without and with a wrong `paperwork` choice.
  - Three records sharing a file: it stays until the last one lets go of it.
  - A batch with one bad event saves none of them.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement.** Read the body in the async route, and do the rest in a thread.
- [ ] **Step 4: Run all tests, then commit:** `feat: add document uploads`

---

### Task 3: Attach and view paperwork

**Files:**
- Create: `frontend/src/components/Attach.tsx`, `frontend/src/screens/Document.tsx`, `frontend/e2e/attach.spec.ts`
- Modify: `frontend/src/{api,types}.ts`, `frontend/src/App.tsx`, `frontend/src/forms/{EventForm,VisitForm}.tsx`, `frontend/src/screens/{Dog,Edit}.tsx`

**Interfaces:**
- `Attach`: `{ dogId, value: DocumentInfo | null, onChange(next), onBusy(busy) }`
- `isNew` in the draft says whether the file was uploaded by this form. Undo deletes only such a file.
- Route `/documents/:id`, which shows the page images from top to bottom, with `Share original`.

**Behavior**
- The button says `Attach a photo or PDF`, as in the mockup. On a phone it offers the camera, the photo library and files.
- If the dog has files already, `Use a file already uploaded` lists them by name and date, with a small picture of page 1.
- While uploading: `Uploading…` with progress and `Cancel`. Saving waits for it. A failure keeps the rest of the form and offers `Try again`.
- Once attached: a small picture of page 1, the file's name, `View` and `Remove`.
- Files over 25 MB are refused on the phone, before anything is sent.
- Switching to the other dog removes the attachment and says so.
- The dog profile's history marks records that have paperwork, in words.
- Deleting a record that has paperwork asks `Delete its paperwork too?`, naming the file, with `Delete both`, `Keep the paperwork` and `Cancel`. `Keep the paperwork` still deletes the record. A record without any asks as it does now, and so does one whose paperwork other records use, which adds `Its paperwork stays on 4 other records.`
- The dog profile lists kept files under `Other paperwork`, each with `View` and `Delete`. With none, the section isn't there.

- [ ] **Step 1: Write the failing browser tests**
  - A vaccine with a PDF is saved, and its pages open from the dog's history.
  - Reloading after the upload keeps the attachment, and so does signing in again.
  - A lost upload answer can be retried, and only one file ends up linked.
  - Replace, remove, cancel, a refused file, and switching dog.
  - Undo after saving deletes a file uploaded by that form, and leaves one that was there before.
  - A second vaccine uses the same file without uploading it again.
  - Each of the three answers when deleting a record. A kept file can be viewed from the profile, then deleted.
  - `expectAccessible` and `expectWellBuilt` with a file attached, uploading and refused.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run everything, then commit:** `feat: attach photos and PDFs to records`

---

### Task 3b: Log several vaccines from one file

**Files:**
- Create: `frontend/src/screens/LogPage.tsx`, `frontend/e2e/log-page.spec.ts`
- Modify: `frontend/src/App.tsx`, `frontend/src/forms/EventForm.tsx`, `frontend/src/screens/{Document,Dog}.tsx`

**Behavior**
- Once a file is attached to a new vaccine, the form offers `Log more vaccines from this page`. A file's own screen offers `Log vaccines from this page`.
- Route `/documents/:id/log`. The page images stay in view above the form, and can be made larger.
- One row per vaccine and day: `Vaccine`, `Date given`, `Next due`, and `Tag number` for rabies. `Clinic` is asked once, for all. `Add another` starts a row with the same date.
- The same vaccine can have several rows, for doses on different days. A new vaccine can be added from the list, as on the Add screen.
- `Next due` stays blank unless typed. Rows without one are counted before saving: `3 vaccines have no due date and will say "Date needed"`.
- A dose already logged for that day is pointed out in its row. Rows can be removed.
- `Save 5 records` saves them all or none. It says records, because one vaccine can have several rows. `Undo` then deletes them all. If only some could be deleted, it says which are left and offers `Undo` again.
- What was typed is kept as in every other form, through a reload or signing in again.

- [ ] **Step 1: Write the failing browser tests**
  - Eight doses of five vaccines from one page, all with the file attached, and their due dates right.
  - One bad row saves nothing, and its field is the one marked.
  - A lost answer doesn't log anything twice. Undo, also when it fails halfway.
  - `expectAccessible` and `expectWellBuilt` with one row and with ten.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run everything, then commit:** `feat: log several vaccines from one file`

---

### Task 4: The proof answer, and one table of statuses

**Files:**
- Create: `backend/src/pet_health/api/proof.py`, `shared/status-cases.json`, `frontend/src/status.ts`
- Test: `backend/tests/{test_proof,test_rules}.py`, `frontend/src/status.test.ts`

**Interfaces:** `GET /api/dogs/{id}/vaccine-proof`:

```
{ dog: {id, name, sex, breed, birth_date, birth_date_is_estimate},
  tz: "America/New_York", today: date,
  vaccines: [{item_id, name, is_rabies, next_due, status,
              events: [{id, given_on, next_due_as_printed, tag_number, document}]}] }
```

- Rabies first, then by name. `events` holds every event from the latest date, or none. `tag_number` is null except for rabies.
- `status.ts`: `statusOn(nextDue, everGiven, today): Status` and `todayIn(tz, now): string`.
- `status-cases.json` covers no date, yesterday, today, 30 and 31 days out, month ends, Feb 29 and never given. Both test suites run every case, so the two versions can't drift apart.

- [ ] **Step 1: Write the failing tests**
  - An expired vaccine, one with no record and one with no date are all listed. An inactive one and a med aren't.
  - Two events on the latest date are both there, each with its own document.
  - No clinic, notes, email or lot number appears anywhere in the answer.
  - `todayIn` gives the New York date just before and after midnight there, on a phone set to Auckland.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement, in one `reading` block**
- [ ] **Step 4: Run all tests, then commit:** `feat: add the vaccine proof endpoint`

---

### Task 5: The summary PDF

**Files:**
- Create: `backend/src/pet_health/summary.py`, `backend/src/pet_health/fonts/`
- Test: `backend/tests/test_summary.py`

**Interfaces:** `GET /api/dogs/{id}/vaccine-summary.pdf`, named like `Takumi vaccine summary 2026-12-28.pdf`

**Behavior**
- The title is `Owner's record`, with `Made on Dec 28, 2026` below it and `This is not a veterinary certificate.` at the foot. No logo, seal or signature line.
- The same facts as the proof answer, in the same order, with each status in words and `as of` the date it was made.
- One US Letter page for up to 20 vaccines. More than that continues on a second page: nothing is dropped to make it fit.
- Figtree comes from the frontend's own font package, converted once and committed with its license. The conversion was tried and works, including letters such as ë and Ł. A letter the font lacks shows as a box, not an error.

- [ ] **Step 1: Write the failing tests.** Read the text back out of the PDF with `pypdfium2`.
  - It has every vaccine, both events from one day, the rabies tag, `Owner's record` and the date.
  - It has no notes, clinic or med.
  - 20 vaccines with long names fit on one page, and all 30 appear when there are 30.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement, then look at the PDF yourself**
- [ ] **Step 4: Run all tests, then commit:** `feat: add the vaccine summary PDF`

---

### Task 6: The proof screen

**Files:**
- Create: `frontend/src/screens/Proof.tsx`, `frontend/e2e/proof.spec.ts`
- Modify: `frontend/src/App.tsx`, `frontend/src/components/Layout.tsx`, `frontend/src/screens/Dog.tsx`, `frontend/src/words.ts`

**Behavior**
- Routes `/proof` and `/proof/:dogId`. The tab bar becomes Today, Dogs, Add, Proof. The dog profile gets the "Vaccine proof" tile.
- The whole screen is light, including the tab bar, whatever the theme.
- The switch between dogs remembers the last one shown.
- `Show rabies certificate` opens the paperwork. With none attached, the button is replaced by `No certificate attached` and a link to add one.
- `Share vaccine summary` opens the share sheet, where "Save to Files" is. Browsers without one download the PDF. The file is loaded before the tap, because iPhones refuse to share after a wait.

| State | Rabies card | In the list |
| --- | --- | --- |
| Current or due soon | `Rabies is current until` **Oct 14, 2029** | `Until Oct 14, 2027` |
| Due today | `Rabies is due` **today** | `Due today` |
| Past due | `Rabies expired on` **Dec 22, 2026** | `Expired Dec 22, 2026` |
| Given, no date | `Rabies has no due date` | `Date needed` |
| Never given | `No rabies vaccine yet`, with `Due Feb 8, 2027` if known | `No record` |
| Not tracked at all | `Rabies isn't tracked` | |

- [ ] **Step 1: Write the failing browser tests**
  - Every row of the table, with an icon and words for each.
  - Two rabies events on one day are both shown, each with its tag and certificate.
  - The screen is light when the phone and the app are both set to dark.
  - `expectAccessible` and `expectWellBuilt`, also with the longest names.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement, then compare a screenshot with the mockup**
- [ ] **Step 4: Run everything, then commit:** `feat: add the vaccine proof screen`

---

### Task 7: Keep proof on the phone

**Files:**
- Create: `frontend/src/proofStore.ts`, `frontend/src/online.ts`, `frontend/e2e/offline.spec.ts`
- Modify: `frontend/src/{api.ts,useLoad.ts}`, `frontend/src/screens/{Proof,Document,Today}.tsx`, the forms' save buttons
- Test: `frontend/src/proofStore.test.ts`

**Interfaces:**
- `sync(): Promise<void>` saves every dog. `saved(dogId): Promise<SavedProof | null>`, with `savedAt`, the proof, the summary and the files.
- `useOnline(): boolean`, false after a request that got no answer and true after the next one that did. `navigator.onLine` only prompts a check: it says yes on Wi-Fi with no internet.

**Behavior**
- **When:** on opening the app, on coming back to it, and after any save. One sync at a time.
- **What:** for each dog, the proof answer, the summary PDF, and for each event in the proof its page images and original. A document never changes, so one already saved is copied, not downloaded again.
- **How:** everything goes into a new cache. Each original is read back and its `sha256` compared, and the rest is read back too. Only then does one last write make that copy the current one, and the old one is deleted. Any failure leaves the old copy in place.
- A dog that no longer exists is removed only after a successful answer says so.
- **On the screen:** the saved copy appears at once, then the server's answer replaces it. The line at the top says `Saved offline, updated Dec 28 at 7:42 PM`, `Saving for offline…`, or `Not saved offline` with `Try again` and the reason, such as a full phone.
- Statuses are always worked out from today's date, also for a copy saved long ago, and again when the app is reopened after midnight.
- **Offline:** save buttons are disabled, with `You're offline, so nothing can be saved.` Today and the profiles say they need a connection and link to Proof. Typing stays.
- **Expired session:** proof shows the saved copy with the usual "Sign in again" notice above it.
- `Save a copy to Files` shares the certificate and summary, because an iPhone can clear an app's storage.

- [ ] **Step 1: Write the failing tests**
  - A sync cut off at each step in turn leaves the old copy whole and current.
  - A damaged file, a full disk and storage that is blocked never show `Saved offline`.
  - Offline, both dogs' proof, summary and certificate open.
  - With the clock moved past a due date while offline, that vaccine says `Expired`.
  - An expired session still shows proof.
  - After a certificate is replaced, the old one is gone from the phone.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run everything, then commit:** `feat: keep vaccine proof on the phone`

---

### Task 8: Open with no connection, from the Home Screen

**Files:**
- Create: `frontend/sw.ts`, `frontend/sw-plugin.ts`, `frontend/public/manifest.webmanifest`, icons at 180, 192 and 512px
- Modify: `frontend/{index.html,vite.config.ts,playwright.config.ts}`, `frontend/src/main.tsx`, `frontend/src/forms/useDraft.ts`, `frontend/src/screens/Today.tsx`, `backend/src/pet_health/frontend.py`
- Test: `frontend/e2e/offline.spec.ts`, `backend/tests/test_frontend.py`

**Behavior**
- The build lists its own files in `sw.js`, with a version from their contents. The worker saves them all or doesn't install.
- It answers page loads with the saved page at once, so weak signal is as fast as none. It ignores everything under `/api`, so `Sign in again` always reaches Cloudflare.
- A new version takes over the next time the app is opened. The one that is open carries on, so typing is safe.
- A file that arrives by redirect is never saved, because it could be Cloudflare's login page.
- The server sends `sw.js` and the manifest with `no-cache`, and answers 404 if they are missing. Today a missing one returns the page.
- The manifest is loaded with `crossorigin="use-credentials"`. The installed app clears the phone's home bar.
- **After a restart** on Today, a form left within the last day is offered as `You have an unfinished record`, with `Continue` and `Discard`. Until one is chosen, its typing is kept.
- Browser tests block service workers, except in `offline.spec.ts`.

- [ ] **Step 1: Write the failing tests**
  - After one visit, close the page, cut the network and open `/`, `/proof` and an unknown address.
  - `/api/sign-in` reaches the server with the worker active.
  - A second build replaces the first, while a half-filled form in the open page is kept.
  - `Continue` brings back the form with its attachment, and `Discard` forgets it.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run everything, then commit:** `feat: open the app with no connection`

---

### Task 9: Whole-app checks and the phone

- [ ] **Step 1:** Add the new screens to `everywhere.spec.ts`, and their error and waiting states to `sometimes.spec.ts`. Fix what fails.
- [ ] **Step 2:** Update the README. Offline only works in the built app, so testing it on a phone means `npm run build`, then `pet-health serve`, then a private tunnel to port 8000 with `APP_ORIGIN` set to the tunnel's address.
- [ ] **Step 3:** Write the step 4 handover. Say that backups in step 5 must include `uploads/`.
- [ ] **Step 4:** Commit: `test: check the new screens for size, text and layout`
- [ ] **Step 5: Hand check by the owner, on an iPhone.** No browser test covers Safari.
  - Add a vaccine with a photo from the camera, then one with a PDF from Files, in under a minute each.
  - Add the app to the Home Screen and open Proof once.
  - Turn on airplane mode, close the app fully, then open Proof, the summary and the rabies certificate for both dogs.
  - Share the summary, and save a copy to Files.
  - Leave a form half filled, close the app, open it again and choose `Continue`.

---

## Step 4 is done when

- [ ] All backend, unit and browser tests pass from a clean clone.
- [ ] A vaccine can be added on a phone, with its PDF, in under a minute.
- [ ] Proof, the summary PDF and the rabies certificate open in airplane mode after closing the app, for both dogs.
- [ ] A vaccine that expires while the phone is offline shows as expired.
- [ ] An expired session keeps the form and its attachment.
- [ ] Automated accessibility checks pass on every new screen.
- [ ] Stop here for review before step 5.
