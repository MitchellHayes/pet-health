# Step 4 handover

Step 4 (uploads, vaccine proof and offline) is built. Written on 2026-12-28. The plan is in
[plans/2026-12-28-step-4-uploads-proof-offline.md](plans/2026-12-28-step-4-uploads-proof-offline.md).
Where this file and the plan differ, this file is newer. The notes in
[step-3-handover.md](step-3-handover.md) still count, except where this file says otherwise.

## Next, in order

1. **The hand check on an iPhone,** which is Task 9, step 5 of the plan. Every browser test runs in
   Chromium, none in Safari. The README says how to try it offline.
2. **The owner's review.**
3. **Step 5:** calendar feed, summary endpoint and backups.

## Notes for step 5 and later

- **Backups must include `uploads/`, not only the database.** Each document is a folder in there with
  the original and a picture of up to 10 pages. A restored database without it has records whose
  paperwork is missing.
- Copying one after the other isn't safe in either order: a file added or deleted in between leaves a
  row without its file. Hold the database's write lock while copying both, or check afterwards that
  every row in the copy has its folder, and start over if one is missing.
- Run `pet-health migrate` for this version: it adds columns to `documents`.
- The server needs about 600 MB for one very large photo. One file is processed at a time.
- A Content-Security-Policy must allow `blob:` images and the service worker, besides the theme script.
- `sw.js`, the manifest and the icons sit behind Cloudflare Access. Whether an iPhone gets the icon
  and manifest there can only be seen on the real address. If not, let those files through.
- The service worker ignores `/api`, `/calendar` and `/healthz`. A new path of the server's has to be
  added in `sw.ts` as well as in `frontend.py`.

## Changed from the plan

- `Save 5 records`, not vaccines, because one vaccine can have several rows.
- `useOnline` says no only after a second request got no answer too. While offline, it looks every
  five seconds.
- The summary on the phone is shared only if it says the same as the screen. Otherwise a new one is
  loaded.
- If the phone is full but has an older copy, proof says `Not saved offline since` with its date.
- The rabies card is green, red when expired, and dark when there is a gap.
- Switching the screen to another dog replaces the address, so Back leaves proof.
- The app's version of the `Continue` offer holds one form. A newer one left behind replaces it.

## Accepted limits

- Undo and `Try again` in a message are still offered offline. They say that it didn't work.
- Proof saves again each time the app is opened or something is saved. Paperwork already on the phone
  is copied, not downloaded.
- If the other person changes a record while a phone is saving proof, the summary in that copy can be
  newer than its list. The next save puts it right.
- A photo or PDF still uploading when the app closes has to be picked again.
- The file name of a certificate shows on its button when there are two without a tag number.
