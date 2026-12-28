# Step 1: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running FastAPI + React skeleton with the full phase 1 database schema, where every request is refused unless it carries a credential the spec allows.

**Architecture:** One ASGI middleware wraps the whole app, static files included, and denies by default. It asks a JWT verifier, the Home Assistant token, or the calendar secret in the database whether to let a request through. The app is built by `create_app(settings)` and started only by our own `pet-health serve` command, so the localhost rule for dev mode can be enforced.

**Tech Stack:** Python 3.13, FastAPI, SQLAlchemy 2, Alembic, SQLite, pydantic-settings, PyJWT[crypto], httpx, uvicorn, pytest. React, TypeScript, Vite, Vitest.

**Spec:** `SPEC.md`

## Global Constraints

- All paths are relative to the repo root, `pet-health/`.
- "SQLite in WAL mode". All state lives in `DATA_DIR`: `app.db`, `uploads/`, `backups/`.
- No Docker. The production server never needs Node.
- "No third-party requests at runtime except Cloudflare's signing keys."
- "Compare secrets in constant time. Return 404 for a bad feed secret."
- "Never trust the plain email header."
- Send `Cache-Control: private, no-store` on every API, document and calendar response, errors included.
- Dates with no time are stored as `YYYY-MM-DD`.
- Mockup health data is fake: never seed it, and don't copy it into tests.
- Never commit a real `.env`.
- Work directly on `main`. No feature branches or worktrees.
- Use current stable library releases and commit the lock files.

## Decisions made in this plan

- `CF_TEAM_DOMAIN` is the full hostname, such as `example.cloudflareaccess.com`.
- Three extra settings: `HOST` (default `127.0.0.1`), `PORT` (default `8000`), `FRONTEND_DIR` (default `frontend/dist` in the repo).
- One extra table, `calendar_feed`, holds the feed secret in plain text because Settings must display the URL.
- One extra endpoint, `GET /api/me`, returns the verified email. It gives step 1 something real to protect.
- FastAPI's docs pages are off because they load scripts from a CDN. The schema stays at `/api/openapi.json`.
- Uvicorn's access log is off because it would write the calendar secret to the journal.
- Deleting a dog or care item that still has records is refused by the database. Deleting a document clears links to it.

**Left for later steps:** CRUD and date rules (2); design tokens, Figtree, the "Sign in again" button, form saving and Playwright (3); uploads and service worker (4); summary, feed contents and rotation (5). Step 6 is on hold.

## Review Focus

1. Empty or non-ASCII tokens and secrets are refused normally, never a 500 (Task 4).
2. A token issued a few seconds "in the future" because of clock drift is accepted (Task 3).
3. If Cloudflare's key endpoint is down, cached keys keep working. With no cached keys the answer is 503, not "signed out" (Tasks 3 and 4).
4. Path variants such as `/api/summary/` and `//api/summary` don't get around the rules, and an unknown `/api` path returns JSON, not the web page (Tasks 4 and 6).
5. Starting against a database that hasn't been migrated stops with a message naming the fix (Task 5).

## File Structure

```
.env.example  .gitignore  README.md
backend/
  pyproject.toml  requirements.lock
  src/pet_health/
    config.py            settings and their validation
    app.py               create_app, routes for healthz and me
    cli.py  __main__.py  serve and migrate commands
    db.py                engine, sessions, migration helpers
    models.py            all tables
    frontend.py          serves the built frontend
    access/keys.py       signing key cache
    access/jwt.py        token verification
    access/secrets.py    constant-time compare, calendar secret lookup
    access/middleware.py who may reach what
    migrations/          Alembic, shipped in the package
  tests/
frontend/
  package.json  package-lock.json  vite.config.ts  index.html
  src/main.tsx  src/App.tsx  src/api.ts  src/api.test.ts
```

---

### Task 1: Backend skeleton and settings

**Files:**
- Create: `.gitignore`, `.env.example`, `backend/pyproject.toml`, `backend/requirements.lock`, `backend/src/pet_health/{__init__,config,app}.py`
- Test: `backend/tests/{conftest,test_config,test_health}.py`

**Interfaces:**
- Produces: `Settings` with fields `app_origin: str`, `data_dir: Path`, `tz: str`, `auth_mode: Literal["cloudflare", "dev"]`, `cf_team_domain: str`, `cf_access_aud: str`, `ha_token: str`, `host: str`, `port: int`, `frontend_dir: Path`; property `issuer -> str`.
- Produces: `create_app(settings: Settings) -> FastAPI`, with settings at `app.state.settings`.
- Produces: fixtures `settings_values() -> dict` (valid cloudflare-mode values, `data_dir` under `tmp_path`, `app_origin="https://pets.example.com"`, `cf_team_domain="team.cloudflareaccess.com"`, `cf_access_aud="test-aud"`, `ha_token="h" * 32`) and `settings`.

- [x] **Step 1: Commit the starting point**

```bash
git add SPEC.md mockups docs && git commit -m "docs: add spec, mockups and step 1 plan"
```

- [ ] **Step 2: Create the package**

`requires-python = ">=3.13"`, `src` layout, script `pet-health = "pet_health.cli:main"`, a `dev` extra with pytest. Include `tzdata` as a dependency. `.gitignore` covers `.env`, `.venv/`, `node_modules/`, `dist/`, `data/`, `__pycache__/`.

```bash
cd backend && python3 -m venv .venv && .venv/bin/pip install -e '.[dev]'
.venv/bin/pip freeze --exclude-editable > requirements.lock
```

- [ ] **Step 3: Write the failing tests**

Build with `Settings(_env_file=None, **values)`. In `test_config.py`:

```python
def test_issuer(settings):
    assert settings.issuer == "https://team.cloudflareaccess.com"

def test_origin_trailing_slash_is_removed(settings_values):
    s = Settings(_env_file=None, **settings_values | {"app_origin": "https://pets.example.com/"})
    assert s.app_origin == "https://pets.example.com"

@pytest.mark.parametrize("bad", [
    {"cf_team_domain": ""}, {"cf_access_aud": ""}, {"ha_token": ""}, {"ha_token": "short"},
    {"tz": "Mars/Base"}, {"auth_mode": "off"},
    {"app_origin": "http://pets.example.com"}, {"app_origin": "https://pets.example.com/app"},
])
def test_bad_settings_are_refused(settings_values, bad):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **settings_values | bad)

@pytest.mark.parametrize("host", ["0.0.0.0", "::", "192.168.1.20", "pets.example.com"])
def test_dev_mode_refuses_non_local_host(settings_values, host):
    with pytest.raises(ValidationError, match="localhost"):
        Settings(_env_file=None, **settings_values | {"auth_mode": "dev", "host": host})

@pytest.mark.parametrize("host", ["127.0.0.1", "::1", "localhost"])
def test_dev_mode_needs_no_cloudflare_settings(host, tmp_path):
    Settings(_env_file=None, auth_mode="dev", host=host, data_dir=tmp_path,
             app_origin="http://localhost:5173", cf_team_domain="", cf_access_aud="", ha_token="")
```

In `test_health.py`: `GET /healthz` returns 200 with body exactly `ok`.

- [ ] **Step 4: Run them and see them fail**

Run: `.venv/bin/pytest -q`. Expected: import errors.

- [ ] **Step 5: Implement `Settings` and `create_app`**

`auth_mode` defaults to `cloudflare` and `tz` to `America/New_York`. `HA_TOKEN` must be at least 32 characters in cloudflare mode. Read `.env` from the working directory for local use. Validation errors must not print secret values (`hide_input_in_errors=True`). `.env.example` lists every setting with a comment and no real values.

- [ ] **Step 6: Run the tests, then commit**

Run: `.venv/bin/pytest -q`. Expected: all pass.
Commit: `feat: add backend skeleton and validated settings`

---

### Task 2: Database and first migration

**Files:**
- Create: `backend/src/pet_health/{db,models}.py`, `backend/src/pet_health/migrations/{env.py,script.py.mako,versions/0001_initial.py}`
- Modify: `backend/src/pet_health/app.py`
- Test: `backend/tests/test_db.py`

**Interfaces:**
- Consumes: `Settings.data_dir`.
- Produces in `db.py`: `prepare_data_dir(data_dir: Path) -> None`, `make_engine(data_dir: Path) -> Engine`, `migrate(engine: Engine) -> None`, `is_current(engine: Engine) -> bool`.
- Produces in `models.py`: `Base`, `Dog`, `CareItem`, `CareEvent`, `Visit`, `Weight`, `Document`, `CalendarFeed`, and `UtcDateTime` (refuses naive datetimes, returns aware UTC).
- Produces: `app.state.engine`, `app.state.sessions: sessionmaker[Session]`; fixture `engine` (migrated, in `tmp_path`).

**Schema:** use the field names in the spec's data model exactly, with integer primary keys. These points go beyond it:

| Table | Rule |
| --- | --- |
| `dogs` | `sex` is `female` or `male`. `name` is required. `birth_date_is_estimate` defaults to false. |
| `care_items` | `kind` is `shot` or `med`. `repeat_unit` is `day`, `week`, `month` or `year`. The two repeat fields are both set or both null, only on meds, and `repeat_every` > 0. `is_rabies` only on shots. `active` defaults to true. Includes `initial_next_due` and `next_due`. |
| `care_events` | `created_by` and `created_at` are required. Index on `(care_item_id, given_on)`. |
| `weights` | `weight_lb` > 0 |
| `documents` | `stored_name` is unique |
| `calendar_feed` | `id` (always 1, enforced), `secret`, `created_at` |

Clinic, reason and notes are nullable text. References to `documents` use `ON DELETE SET NULL`; every other foreign key uses `ON DELETE RESTRICT`. Enforce all of this with named database constraints.

- [ ] **Step 1: Write the failing tests**

```python
def test_pragmas(engine):
    with engine.connect() as c:
        assert c.exec_driver_sql("PRAGMA journal_mode").scalar() == "wal"
        assert c.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1
        assert c.exec_driver_sql("PRAGMA busy_timeout").scalar() == 5000

def test_migration_matches_models(engine):
    with engine.connect() as c:
        ctx = MigrationContext.configure(c)
        assert compare_metadata(ctx, Base.metadata) == []

def test_is_current(tmp_path):
    engine = make_engine(tmp_path)
    assert is_current(engine) is False
    migrate(engine)
    assert is_current(engine) is True
    migrate(engine)  # running twice is harmless
```

Also write these, each with one valid row and one that breaks the rule:

- `test_data_dir_layout`: `prepare_data_dir` creates `uploads/` and `backups/`, and new folders have mode `0o700`.
- `test_dates_are_stored_as_iso_text`: raw SQL reads back `"2028-02-29"`.
- `test_created_at_round_trips_as_aware_utc`, and a naive datetime raises.
- `test_schema_rejects`: parametrized over every rule in the table above, expecting `IntegrityError`.
- `test_item_can_be_due_before_any_event`: `initial_next_due` and `next_due` are set with no events.
- `test_deleting_dog_with_records_is_refused`: `IntegrityError`.
- `test_deleting_document_clears_links`: covers a dog photo, a care event and a visit.

- [ ] **Step 2: Run them and see them fail**

Run: `.venv/bin/pytest tests/test_db.py -q`. Expected: import errors.

- [ ] **Step 3: Implement the models, engine and migration**

Set pragmas in a SQLAlchemy `connect` event. Configure Alembic in code, with `render_as_batch=True`, a constraint naming convention and no `alembic.ini`, so it works from an installed package. Make sure the migration files are included as package data.

`dogs` and `documents` refer to each other. SQLite can't add a foreign key later, so write `dogs.photo_document_id` inline in the migration's `create_table`; SQLite allows a reference to a table that doesn't exist yet.

- [ ] **Step 4: Run all tests, then commit**

Run: `.venv/bin/pytest -q`. Expected: all pass.
Commit: `feat: add phase 1 database schema`

---

### Task 3: Cloudflare token verification

**Files:**
- Create: `backend/src/pet_health/access/{__init__,keys,jwt}.py`
- Modify: `backend/tests/conftest.py`
- Test: `backend/tests/test_jwt.py`

**Interfaces:**
- Produces in `keys.py`: `KeysUnavailable(Exception)`; `fetch_keys(issuer: str) -> dict` (async, GETs `{issuer}/cdn-cgi/access/certs`, 5 second timeout); `KeyCache(fetch: Callable[[], Awaitable[dict]], now: Callable[[], float] = time.monotonic)` with `async get(kid: str) -> PyJWK | None`.
- Produces in `jwt.py`: `AccessDenied(Exception)`; `JwtVerifier(keys: KeyCache, issuer: str, audience: str)` with `async verify(token: str) -> str`, which returns the email.
- Produces: fixtures `make_token(*, key=None, kid="k1", alg="RS256", drop=(), **claims) -> str` and `fake_keys`, a fetch stub with a `calls` counter, a replaceable key set and a `fail` switch. Generate RSA keys in the fixture.

**Cache rules:** refresh when the key ID is unknown or the cache is over 1 hour old, but never try more than once in 10 seconds. The limit stops junk tokens from flooding Cloudflare. If a refresh fails and there are cached keys, keep using them. If there are none, raise `KeysUnavailable`. Concurrent callers share one fetch. Skip any key PyJWT can't load.

- [ ] **Step 1: Write the failing tests**

`test_valid_token_returns_email` expects `a@example.com`. `test_refused` expects `AccessDenied` for each of these:

| Case | Token |
| --- | --- |
| forged | signed by a different key, same `kid` |
| expired | `exp` 5 minutes ago |
| wrong audience | `aud=["other"]` |
| wrong issuer | `iss="https://evil.cloudflareaccess.com"` |
| wrong algorithm | `alg="none"`, and HS256 |
| missing claim | each of `exp`, `iat`, `iss`, `aud`, `email` dropped in turn |
| empty email | `email=""` |
| garbage | `""`, `"abc"`, `"a.b.c"`, `"é.é.é"` |
| unknown key | `kid="nope"` |

Then the cache and clock behavior:

- `test_small_clock_drift_is_accepted`: `iat` and `nbf` 10 seconds ahead still returns the email.
- `test_keys_are_cached`: two verifications, `fake_keys.calls == 1`.
- `test_key_rotation`: swap the key set, advance the clock 11 seconds, and a token with the new `kid` passes with `calls == 2`.
- `test_unknown_key_flood`: 50 tokens with unknown IDs inside 10 seconds cause at most 2 fetches.
- `test_outage_with_cached_keys`: `fail` on, clock past 1 hour, known key still passes.
- `test_outage_without_cached_keys`: raises `KeysUnavailable`.

- [ ] **Step 2: Run them and see them fail**

Run: `.venv/bin/pytest tests/test_jwt.py -q`. Expected: import errors.

- [ ] **Step 3: Implement the cache and verifier**

Allow RS256 only and 30 seconds of leeway. Turn every PyJWT error into `AccessDenied`. Never log the token.

- [ ] **Step 4: Run all tests, then commit**

Run: `.venv/bin/pytest -q`. Expected: all pass.
Commit: `feat: verify Cloudflare Access tokens`

---

### Task 4: Access middleware

**Files:**
- Create: `backend/src/pet_health/access/{secrets,middleware}.py`
- Modify: `backend/src/pet_health/app.py`, `backend/tests/conftest.py`
- Test: `backend/tests/test_access.py`

**Interfaces:**
- Consumes: `JwtVerifier`, `KeyCache`, `AccessDenied`, `KeysUnavailable`, `app.state.sessions`, `CalendarFeed`.
- Produces in `secrets.py`: `matches(candidate: str, expected: str) -> bool` (compares UTF-8 bytes with `hmac.compare_digest`; false if either is empty); `calendar_secret_ok(sessions: sessionmaker[Session], candidate: str) -> bool`.
- Produces in `middleware.py`: `AccessMiddleware`, a plain ASGI middleware. It sets `request.state.user_email: str` for browser callers.
- Changes: `create_app(settings: Settings, *, fetch: Callable[[], Awaitable[dict]] | None = None) -> FastAPI`; `None` means the real `fetch_keys`.
- Produces: `GET /api/me -> {"email": str}`.

**Rules, checked in this order against the exact path:**

1. `GET /healthz`: open.
2. Anything under `/calendar/`: allowed only for `GET /calendar/<secret>.ics` with the right secret. Everything else is 404, even with a valid JWT.
3. `GET /api/summary` with the right bearer token: allowed.
4. Dev mode: allowed as `dev@localhost`, but 403 if `scope["server"]` isn't a loopback address. This catches the app being started some way other than our command.
5. Otherwise a valid `Cf-Access-Jwt-Assertion` is required. If it's missing or bad: 401 `{"detail": "Not signed in"}`, the same for every reason. `KeysUnavailable`: 503 `{"detail": "Can't check sign-in right now"}`.
6. For callers from rules 4 and 5, any method except GET, HEAD and OPTIONS needs `Origin` equal to `APP_ORIGIN`. If it's missing or different: 403 `{"detail": "Request came from another site"}`.

WebSocket connections are closed. Add the no-store header to every `/api` and `/calendar` response here, refusals included.

- [ ] **Step 1: Write the failing tests**

The `client` fixture adds probe routes to a real app, because the endpoints arrive in later steps: `GET` and `POST /api/summary`, `POST /api/dogs`, `GET /calendar/{name}` and `GET /page`. It stores the feed secret `"s" * 43`.

`test_who_can_reach_what` checks status codes:

| Request | No credential | JWT | HA token | HA token as JWT header |
| --- | --- | --- | --- | --- |
| `GET /healthz` | 200 | 200 | 200 | 200 |
| `GET /page` | 401 | 200 | 401 | 401 |
| `GET /api/me` | 401 | 200 | 401 | 401 |
| `GET /api/summary` | 401 | 200 | 200 | 401 |
| `POST /api/summary` (good Origin) | 401 | 200 | 401 | 401 |
| `POST /api/dogs` (good Origin) | 401 | 200 | 401 | 401 |
| `GET /calendar/<secret>.ics` | 200 | 200 | 200 | 200 |
| `GET /calendar/wrong.ics` | 404 | 404 | 404 | 404 |
| `POST /calendar/<secret>.ics` | 404 | 404 | 404 | 404 |

Also write:

- `test_bad_jwts_get_401`: forged, expired and wrong audience, through HTTP.
- `test_plain_email_header_is_ignored`: `Cf-Access-Authenticated-User-Email` alone gets 401. Sent with a valid JWT for another address, `/api/me` returns the JWT's email.
- `test_odd_credentials_are_refused_cleanly`: empty and non-ASCII (`"é"`, sent as raw bytes) bearer tokens get 401. An empty and a non-ASCII calendar secret get 404.
- `test_no_feed_secret_yet`: with an empty `calendar_feed` table, `/calendar/.ics` and `/calendar/x.ics` get 404.
- `test_path_variants_stay_closed`: with the HA token, `/api/summary/`, `//api/summary`, `/api/summary/../dogs` and `/API/summary` never return 200.
- `test_origin`: with a valid JWT, `POST /api/dogs` gets 403 for a missing Origin, `null`, `https://evil.example` and `https://pets.example.com.evil.example`, and 200 for the real one.
- `test_key_outage_is_503`.
- `test_no_store_everywhere`: the header is exactly `private, no-store` on 200, 401, 403, 404 and 503 responses under `/api` and `/calendar`.
- `test_dev_mode`: `/api/me` returns `dev@localhost` with base URL `http://127.0.0.1`, and 403 with `http://192.168.1.20`.
- `test_schema_is_protected`: `/api/openapi.json` is 401 without a JWT and 200 with one. `/docs` and `/redoc` are not served by FastAPI.

- [ ] **Step 2: Run them and see them fail**

Run: `.venv/bin/pytest tests/test_access.py -q`. Expected: failures.

- [ ] **Step 3: Implement the middleware and `/api/me`**

Run the calendar database lookup in a thread so it doesn't block the event loop. Make this the outermost middleware.

- [ ] **Step 4: Run all tests, then commit**

Run: `.venv/bin/pytest -q`. Expected: all pass.
Commit: `feat: refuse every request without an allowed credential`

---

### Task 5: Serve and migrate commands

**Files:**
- Create: `backend/src/pet_health/{cli,__main__}.py`
- Test: `backend/tests/test_cli.py`

**Interfaces:**
- Consumes: `Settings`, `create_app`, `prepare_data_dir`, `make_engine`, `migrate`, `is_current`.
- Produces: `main(argv: list[str] | None = None) -> int`, with subcommands `serve` and `migrate`.

- [ ] **Step 1: Write the failing tests**

Set the environment with `monkeypatch`, change into an empty folder so no `.env` is read, and replace `uvicorn.run` with a recorder.

- `test_migrate_creates_database`: returns 0 and `app.db` is current. A second run also returns 0.
- `test_serve_refuses_unmigrated_database`: returns 1, stderr contains `pet-health migrate`, and uvicorn is not called.
- `test_serve_refuses_dev_mode_on_lan`: `AUTH_MODE=dev`, `HOST=0.0.0.0` returns 1, stderr contains `localhost`, and uvicorn is not called.
- `test_settings_error_hides_secrets`: `HA_TOKEN=hunter2` returns 1, and `hunter2` is not in the output.
- `test_serve_options`: uvicorn gets the configured host and port, `access_log=False`, `proxy_headers=False`.

- [ ] **Step 2: Run them and see them fail**

Run: `.venv/bin/pytest tests/test_cli.py -q`. Expected: import errors.

- [ ] **Step 3: Implement the commands**

Migrations never run by themselves on `serve`, because the deploy takes a backup first. Don't expose a module-level `app`, so nobody can start it with a bare `uvicorn` command.

- [ ] **Step 4: Run all tests, then commit**

Run: `.venv/bin/pytest -q`. Expected: all pass.
Commit: `feat: add serve and migrate commands`

---

### Task 6: Frontend skeleton, served by the backend

**Files:**
- Create: everything under `frontend/` in the file structure above, `backend/src/pet_health/frontend.py`, `README.md`
- Modify: `backend/src/pet_health/app.py`
- Test: `frontend/src/api.test.ts`, `backend/tests/test_frontend.py`

**Interfaces:**
- Consumes: `Settings.frontend_dir`, `GET /api/me`.
- Produces in `api.ts`: `class SessionExpiredError extends Error`; `class ApiError extends Error { status: number }`; `apiFetch<T>(path: string, init?: RequestInit): Promise<T>`, which adds the `/api` prefix.
- Produces in `frontend.py`: `add_frontend(app: FastAPI, frontend_dir: Path) -> None`, called last in `create_app`.

- [ ] **Step 1: Write the failing frontend tests**

Create the Vite `react-ts` project with strict TypeScript and scripts `dev`, `build` (type check, then build) and `test` (`vitest run`). Remove the template's demo content. In `api.test.ts`, with `fetch` stubbed:

- It calls `/api/me` with `redirect: "manual"`.
- A response with `type: "opaqueredirect"` throws `SessionExpiredError`.
- A 401 throws `SessionExpiredError`.
- A 503 throws `ApiError` with `status` 503 and the server's `detail` as its message.
- A 502 with an HTML body throws `ApiError` with `status` 502, not a JSON parsing error.
- A 204 resolves to `undefined`.

- [ ] **Step 2: Write the failing backend tests**

Use a temporary folder with `index.html` and `assets/app.js`. With a valid JWT:

- `/` and `/dogs/1` return `index.html` with `Cache-Control: no-cache`.
- `/assets/app.js` returns the script, and `/assets/missing.js` returns 404, not the page.
- `/api/nope` returns 404 with a JSON body.
- `/%2e%2e/secret.txt` never returns a file placed outside the folder.
- With no JWT, `/` and `/assets/app.js` return 401.
- If the folder doesn't exist, the app still starts and `/healthz` works.

- [ ] **Step 3: Run both suites and see them fail**

Run: `npm test` in `frontend/`, `.venv/bin/pytest tests/test_frontend.py -q` in `backend/`. Expected: failures.

- [ ] **Step 4: Implement `api.ts`, `App.tsx` and `frontend.py`**

`App.tsx` is a placeholder that step 3 replaces: it shows "Pet health" and "Signed in as {email}", or the error message. Vite's dev server listens on `localhost:5173` and forwards `/api` to `http://127.0.0.1:8000`.

- [ ] **Step 5: Write the README's local development section**

Cover first-time setup, `.env` values for dev mode (`AUTH_MODE=dev`, `APP_ORIGIN=http://localhost:5173`, `DATA_DIR=./data`), `pet-health migrate`, `pet-health serve`, `npm run dev`, and both test commands. Deployment notes wait for step 6.

- [ ] **Step 6: Check the whole thing by hand**

Follow the README from a clean clone in a temporary folder.

- `npm run build` succeeds, and `http://localhost:5173` shows "Signed in as dev@localhost".
- With `AUTH_MODE=cloudflare` and dummy settings, `curl -i http://127.0.0.1:8000/` returns 401 and `/healthz` returns `ok`.
- `AUTH_MODE=dev HOST=0.0.0.0 pet-health serve` refuses to start.
- Search `frontend/dist` for `https://` and confirm nothing loads from another site. Links inside library error messages are fine.

- [ ] **Step 7: Run both suites, then commit**

Expected: all pass.
Commit: `feat: add frontend skeleton`

---

## Step 1 is done when

- [ ] Both test suites pass from a clean clone.
- [ ] Requests with no JWT, a forged JWT, an expired JWT or the wrong audience are all refused.
- [ ] The Home Assistant token reaches only `GET /api/summary`.
- [ ] Dev mode can't be reached from another machine.
- [ ] Stop here for review before step 2.
