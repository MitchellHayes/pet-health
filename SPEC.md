# Pet health tracker: phase 1 spec

A self-hosted PWA for two people to track health records for any number of dogs and cats.
It must do three things well: never miss a vaccine or med, add a record in under a minute, and show vaccine proof on a phone with no signal: rabies first, then every other vaccine with its dates.

`docs/design/STYLE_GUIDE.md` says how every screen looks and behaves, and `mockups/redesign/` holds the approved screens as HTML. Match their layout and look. All health data in them is fake: never seed it.
Read them as source for markup, sizes and colors. They use a template syntax and will not render on their own in a browser. `Dark` in a file name means the OLED version. This spec wins on data, rules, security and wording, and the style guide wins on look.
The Labs files in `mockups/` are older. They show what a labs screen must contain but not how it should look.

## Scope

**Build now:** pets, vaccines, meds, vet visits, weights, PDF and photo uploads, offline vaccine proof, read-only API token.

**Later, do not build:** labs and lab charts (phase 2), the Home Assistant integration (phase 3), PDF autofill (phase 4). Hide the Labs tab, the Lab form and every link to labs until phase 2.

**Never in this app:** Fi collar data. It stays in Home Assistant.

## Stack

- Backend: Python, FastAPI, SQLAlchemy, Alembic, SQLite in WAL mode
- Frontend: React, TypeScript, Vite, a service worker for the PWA
- Tests: pytest, Vitest, Playwright
- Runs natively in an unprivileged Debian LXC on Proxmox, as a systemd service. No Docker.
- FastAPI serves the built frontend. Build it on the devbox: the LXC never needs Node.
- All state lives in `DATA_DIR` (`/var/lib/pet-health` in production): `app.db` and `uploads/`
- Self-host the Figtree font. No third-party requests at runtime except Cloudflare's signing keys.

## Access

There are no user accounts, passwords or login screens. Cloudflare Access sits in front and allows two email addresses.

The app still checks every request itself, so reaching the server directly gets nobody in. A request must carry one of:

| Caller | Credential | Can reach |
| --- | --- | --- |
| Browser | Valid Cloudflare Access JWT in `Cf-Access-Jwt-Assertion` | Everything |
| Home Assistant, over LAN | `Authorization: Bearer <HA_TOKEN>` | `GET /api/summary` only |

- Verify the JWT signature, issuer, audience and expiry against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`. Cache the keys and refetch on an unknown key ID.
- Never trust the plain email header. Take the email from the verified JWT and store it as `created_by`.
- Compare secrets in constant time.
- `GET /healthz` is open and returns only `ok`.
- `AUTH_MODE=dev` skips the check for local work. Refuse to start in that mode unless bound to localhost.
- Reject cross-site writes by checking `Origin`.

**When the Access session expires,** API calls get redirected to a login page on another domain. Call `fetch` with `redirect: "manual"`, detect that case, and show a "Sign in again" button. A plain reload can be answered by the service worker's cached shell and never reach Cloudflare, so the button must navigate to a URL the service worker always passes to the network. Before leaving, save any half-filled form on the phone, and restore it after sign-in. Load the manifest with `crossorigin="use-credentials"`.

## Data model

Dates with no time are stored as `YYYY-MM-DD`. "Today" uses the `TZ` setting, never UTC.

**pets:** id, name, species (`dog` or `cat`), color (the name of one of six), sex, breed (can be empty), birth_date (nullable), birth_date_is_estimate, photo_document_id (nullable), archived

**care_items:** something a pet needs on a schedule
- id, pet_id, kind (`shot` or `med`; the app shows `shot` as "vaccine"), name
- initial_next_due (nullable): the due date entered by hand, before any event
- next_due (nullable): the working due date, set by the rules below
- repeat_every and repeat_unit (nullable, meds only)
- is_rabies, active

**care_events:** one time it was given
- id, care_item_id, given_on, next_due_as_printed (nullable): for a med, the next date the user confirmed
- product, lot_number, tag_number, duration_label (all nullable)
- clinic, notes, document_id (nullable), created_by, created_at

**visits:** id, pet_id, visited_on, clinic, reason, notes, document_id (nullable)

**weights:** id, pet_id, weighed_on, weight_lb

**documents:** id, pet_id, original_name, stored_name, mime_type, size, sha256, created_at

A care item can have a `next_due` before it has ever been given. That covers a puppy's first rabies vaccine.

### Rules

1. Status comes from `next_due`: before today is **overdue**, within 30 days is **due soon**, later is **current**. No date is **date needed**. An item never given is never "current".
2. Saving an event updates its item's `next_due`. An event older than the latest one must not change it. Rule 7 covers two events on one day.
3. **Never calculate a vaccine's next due date.** If the paperwork has none, leave it blank and show "date needed".
4. Meds with a repeat may suggest a next date, which the user can change before saving. A monthly med given on Jan 31 is next due on the last day of February.
5. The pet's tile on Today counts active vaccines that have been given and are not past their due date, out of all active vaccines. "Due soon" counts. "Overdue", "date needed" and never given do not.
6. Editing, deleting or undoing an event recalculates the item from its remaining events. If none remain, `next_due` goes back to `initial_next_due`. Confirm before deleting; Undo needs no confirmation.
7. Two events for one item on the same day are both kept and both shown, each with its own details. Neither replaces the other. The item's `next_due` is the earliest date among them, ignoring any with no date, so a reminder can come early but never late.
8. A pet is archived before it can be deleted. An archived pet is out of sight everywhere but in Settings, with everything it has, and can be restored. Deleting it takes all its records and files, and asks for its name.
9. A med that several pets of one species share is one row on Today, with one "Mark given". A dog and a cat never share a row, because some meds for dogs are toxic to cats.
10. A vaccine or med with records stops being tracked before it can be deleted. Deleting it takes its records, and asks what to do with its paperwork. A file that another record has always stays.

## API

All under `/api`, JSON, with an OpenAPI schema.

- Create, read, update and delete for `pets`, `care-items`, `care-events`, `visits`, `weights`
- `GET /pets?archived=true`, and `PUT /pets/{id}/archived` to archive or restore a pet
- `POST /documents`, `GET /documents/{id}/file`, `DELETE /documents/{id}`
- `GET /today`: the headline and its parts, each pet's vaccines by status, overdue items, items with no date, upcoming items
- `GET /pets/{id}/vaccine-proof`: pet details, plus the latest event for every active vaccine (every event from the latest date, if there are several) with given date, next due, status and document ID. Rabies comes first and includes its tag number.
- `GET /pets/{id}/vaccine-summary.pdf`: the same facts as a one-page PDF to share
- `GET /summary`: per pet its species, every tracked item with a due date (earliest first, each with days left and an overdue flag), the tracked items with no date, and the latest weight. No clinic, notes, tag numbers or documents.

Send `Cache-Control: private, no-store` on every API and document response.

The app sends `App-Version` with each request, a number that goes up with any change an older app would misread. To any other number, or none, the API answers 410 and asks to close the app and open it again. A phone goes on using an old app until then. `/me`, `/summary` and `/sign-in` don't need it.

A filter that a list doesn't know is refused, never ignored.

### Uploads

- Accept PDF, JPEG, PNG and HEIC, up to 25 MB. Check the file's contents, not its extension.
- Store under a random name. Send `X-Content-Type-Options: nosniff`.
- Keep the original file untouched. Make a JPEG copy of HEIC files for display.

## Screens

The drawings are in `mockups/redesign/`. Those that start with `Pets` are for three pets or more.

| Screen | Drawings | Notes |
| --- | --- | --- |
| Today | `NewToday`, `NewTodayCalm`, `PetsToday` | The headline states the most urgent fact. Design the all-clear state too. |
| Pet profile | `NewDog`, `NewEnzo`, `PetsProfile` | One shared screen for all pets, with weight chart, vaccines, meds and visits. Shows the latest days of its history. |
| Full history | `NewHistory` | Every event and visit of one pet, for ten years or more, by year, vaccine, med or visit. Says who added each event, and shows both of two on the same day. |
| Vaccine proof | `NewProof`, `NewProofEnzo`, `NewProofUnsaved`, `PetsProof` | Rabies on top, all other vaccines with dates below, and a switch between pets. Follows the theme, like every screen. |
| Add a record | `NewAdd`, `NewAddPaper`, `PetsAdd` | Tabs for vaccine, med, visit and weight. Remembers the last clinic. |
| Edit or delete a record | `NewEdit`, `NewDelete` | Asks before deleting, and what to do with its paperwork. |
| Paperwork | `NewFile`, `NewLogPage` | The viewer, and logging several vaccines from one page. |
| Settings | `NewSettings`, `PetsSettings` | Edit, archive and delete pets and care items, theme. |
| Add or edit a pet | `PetsForm` | Dog or cat, name and color, with a preview. |

- Tab bar for phase 1: Today, Pets, Add, Proof. Settings opens from Today.
- "Mark given" on Today logs a med in one tap, then offers Undo. For pets that share a row, it logs one event each. On a pet's page it logs only that pet.
- First run opens a short setup for adding pets and their due dates, with an optional last given date for what was given before the app.
- On wide screens, cap the content width and keep it readable. No separate desktop layout.

### Vaccine proof

- List every active vaccine, including expired ones and ones with no record. Never hide a gap.
- If a vaccine's latest date has more than one event, show them all, on the screen and in the summary PDF.
- Label the summary PDF "Owner's record" with the date it was made. It must not look like a vet's document. Original paperwork stays one tap away.
- Leave out notes, meds, weights and home address.

### Offline

- Installable to the Home Screen. The app shell loads with no connection.
- After every successful sync, save each pet's vaccine proof, summary PDF, and the paperwork for the latest event of each vaccine, or for every event from the latest date if there are several. Show when it was last updated.
- Work out each vaccine's status from today's date on the phone, so an old saved copy never shows an expired vaccine as current.
- Say "Saved offline" only after reading the saved copy back.
- Offline is read-only. Disable saving and say why. No sync queue.
- iOS can clear this storage, so offer "Save a copy to Files".

## Look

`docs/design/STYLE_GUIDE.md` has the colors, type, sizes and parts. The colors are defined once, in `frontend/src/styles/tokens.css`.

The theme follows the phone, with a manual override in Settings.

## Accessibility

- Meet WCAG 2.2 AA in both themes.
- Status always has words and an icon, never color alone.
- Touch targets are at least 44px. Keyboard focus is always visible.
- Every field has a real label. Errors say what to fix and are announced.
- Charts have a text summary and a list of the same values.
- Respect Reduce Motion and larger text sizes.

## Backups

The app makes no backups of its own. Proxmox backs up the whole LXC.

- Run the job every night in snapshot mode, so the database and `uploads/` are from the same moment. The LXC's storage must support snapshots, such as ZFS or LVM-thin.
- Save the backups to storage that is not the Proxmox host's own disk, and send a message when a job fails.
- Keep 14 daily and 12 monthly backups.
- The live database never sits on a network share, because SQLite over NFS or SMB can lock up or corrupt.

## Settings (environment)

`APP_ORIGIN`, `DATA_DIR`, `TZ=America/New_York`, `AUTH_MODE`, `CF_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `HA_TOKEN`

Commit a `.env.example`, never a real `.env`.

## Hosting and deployment

**The LXC:** unprivileged Debian, 1 core, 1 GB RAM, 10 GB on local storage.

**Layout**

- `/opt/pet-health/releases/<version>`: code, virtual environment and built frontend. `/opt/pet-health/current` links to the live one.
- `/var/lib/pet-health`: all data, owned by the service user
- `/etc/pet-health/pet-health.env`: settings and secrets, readable only by root and the service

**The service** runs as its own user with no login shell, restarts on failure, logs to the journal, and may write only to its data folder. Use systemd's sandboxing options for that.

**The Ansible role** provisions the LXC and deploys the app. Before writing it, read the existing Ansible repo and follow its conventions for LXC creation, naming, variables and secrets. Ask for the repo path if it isn't given. Keep secrets in whatever that repo already uses, such as Vault.

**Each deploy, in order**

1. Build and test a versioned release on the devbox
2. Copy it to the LXC and install into a new release folder
3. Stop the service and take a Proxmox snapshot of the LXC
4. Run migrations, switch the `current` link and start the service
5. Check `/healthz`. If it fails, roll back to the snapshot and report the error.

Keep the last three releases. Running the role twice with no changes must change nothing.

## Deployment notes for the README

1. Create a Cloudflare Access app for the hostname. Allow the two emails and set the session to one month.
2. Turn off Cloudflare caching for this hostname.
3. Have the reverse proxy accept public traffic for this host only from Cloudflare.
4. Point Home Assistant at the LAN address with `HA_TOKEN`.

## Build order

Stop for review after each step.

1. Project skeleton, database, access checks and their tests
2. Pets, care items, events, visits, weights and the date rules
3. Today, pet profile and Add screens in both themes
4. Uploads, vaccine proof and offline
5. Summary endpoint
6. Ansible role, systemd service, Proxmox backups, first deploy and README. **On hold:** do not start until asked.

## Done when

- [ ] A vaccine can be added on a phone, with its PDF, in under a minute
- [ ] Vaccine proof, the summary PDF and the rabies certificate open in airplane mode after closing the app, for every pet
- [ ] A vaccine that expires while the phone is offline shows as expired
- [ ] Requests with no JWT, a forged JWT, an expired JWT or the wrong audience are all refused
- [ ] The Home Assistant token cannot read records or write anything
- [ ] Home Assistant reads the summary over the LAN
- [ ] An expired Access session shows "Sign in again" and keeps the form
- [ ] A vaccine with no printed due date shows "date needed", not a guess
- [ ] Tests cover today, yesterday, 30 days out, month ends, leap years and the hours around midnight
- [ ] A Proxmox backup restores to a new LXC, and a document opens there
- [ ] The app comes back by itself after the LXC reboots
- [ ] A deliberately broken release rolls back with no data lost
- [ ] Automated accessibility checks pass on every screen, plus one manual VoiceOver pass
