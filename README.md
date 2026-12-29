# Pet health

A self-hosted health record tracker for one household's dogs and cats.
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

### See it on a phone

The server only listens on this computer, so a phone needs an HTTPS tunnel to port
5173, such as a forwarded port in VS Code.

- **Keep the tunnel private,** open only to your own account. Dev mode has no
  sign-in, so anyone who can open the address can read and change every record.
- The tunnel has to pass requests on with the host `localhost:5173`. Under any other
  name the app is refused.
- If saving is refused with `Request came from another site`, set `APP_ORIGIN` in
  `.env` to the tunnel's address, such as `https://example.devtunnels.ms`, and restart.
  Saving at <http://localhost:5173> then stops working until you set it back.
- Close the tunnel when you are done.

### Try it offline on a phone

`npm run dev` has no service worker, so only the built app opens without a connection.

1. In `frontend/`, run `npm run build`.
2. In `.env`, set `APP_ORIGIN` to the address of a private tunnel to port 8000, such as
   `https://example-8000.devtunnels.ms`. The advice above about tunnels counts here too.
3. From the top of the repo, run `backend/.venv/bin/pet-health migrate`, then
   `backend/.venv/bin/pet-health serve`.
4. Open the tunnel's address on the phone and add it to the Home Screen. Open Proof from there,
   and wait until it says "Saved offline".
5. Turn on airplane mode, close the app fully and open it again.

After another build, the new version takes over once the app has been closed and opened again.

### Tests

```bash
cd backend
.venv/bin/pytest -W error
cd ../frontend
npm test
npm run e2e
```

`npm run e2e` builds the app and tests it in a browser, on an empty database of its
own. It needs a browser and its system libraries, which you install once. Run these
from `frontend/`:

```bash
npx playwright install chromium
sudo env "PATH=$PATH" npx playwright install-deps chromium
```

`npm run e2e:only` skips the build. The tests run two to six at a time, depending on the
computer, each against its own server on a port from 8020 up, so only one run can be going
at once.

Nothing is recorded by default, to keep the run fast. To get a trace of each test that
fails, then open one:

```bash
npm run e2e:only -- --trace retain-on-failure
npx playwright show-trace test-results/<folder of the test>/trace.zip
```
