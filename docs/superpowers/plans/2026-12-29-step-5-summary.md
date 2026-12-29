# Step 5: Summary for Home Assistant

**Status:** built, waiting for the owner's approval. Delete this file after that.

**Goal:** Home Assistant can read what is due and the latest weights, so that it can send reminders.

## Decided on 2026-12-29

- **No backups in the app.** Proxmox backs up the whole LXC, in step 6.
- **No calendar feed.** Home Assistant sends the reminders, in phase 3.
- The summary lists every tracked item with a due date, not only the next one. Two can be due on one day.
- Items with no due date are listed apart, under `needs_date`, so that Home Assistant can ask for one.
- Nothing in Settings changes, so there is nothing to check on an iPhone.

## Built

- `GET /api/summary` in `backend/src/pet_health/api/summary.py`, with tests in `backend/tests/test_api_summary.py`
- The stand-in for it in `tests/conftest.py` is gone. The access tests now check the real one, and expect the same as before.
