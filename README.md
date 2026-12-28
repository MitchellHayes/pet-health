# Pet health

A self-hosted health record tracker for one household's dogs.
It is still being built and is not ready to use.

## Local development

You need Python 3.13 or newer and Node 22.22.2 or newer. Run these from the top
of the repo unless a step changes folder.

### First-time setup

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.lock -e '.[dev]'
cd ../frontend
npm ci
cd ..
cp .env.example .env
```

In `.env`, set these three values and leave the others empty:

```
APP_ORIGIN=http://localhost:5173
DATA_DIR=./data
AUTH_MODE=dev
```

`AUTH_MODE=dev` skips sign-in. The server refuses to start in this mode unless it
listens on localhost only.

### Run it

Create the database, then start the backend and frontend together:

```bash
backend/.venv/bin/pet-health migrate
cd frontend
npm run dev
```

Ctrl+C stops both. Restart it after changing backend code. To run the backend on
its own, use `backend/.venv/bin/pet-health serve` from the top of the repo.

Open <http://localhost:5173>. Use that exact address: the backend refuses changes
that come from any origin other than `APP_ORIGIN`.

The backend reads `.env` from the folder you start it in, and `DATA_DIR=./data`
is relative to that folder too. Run `migrate` again after the database schema
changes.

### Tests

```bash
cd backend
.venv/bin/pytest -W error
cd ../frontend
npm test
npm run e2e
```

`npm run e2e` builds the app and tests it in a browser, on an empty database of its
own. It needs a browser and its system libraries once:

```bash
npx playwright install chromium
sudo env "PATH=$PATH" npx playwright install-deps chromium
```

`npm run e2e:only` skips the build. To run test files side by side, give each its
own port: `E2E_PORT=8021 npm run e2e:only -- shell`.
