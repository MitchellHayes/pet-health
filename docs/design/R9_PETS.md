# R9: any number of dogs and cats

The app was built for two dogs. This stage lets it hold any number of dogs and cats, without making it worse for two dogs.

Use the prompt in `PROMPT.md`, with `Stage: R9` as its last line.

## How to build it

**The plan.** List every place that stores or sends the word "dog": tables, API, addresses, saved data on the phone and the summary. Say for each what happens to what is already there.

**Two parts,** each with all tests passing. Stop for review between them.
- **A.** *Built on 2026-12-29.* Rename dogs to pets everywhere, and add the kind of pet and its color. Nothing else on the screen changes except words.
- **B.** The new screens for three or more pets, the faces and the colors.

**Before migrating real data,** stop the app and copy the whole `DATA_DIR`. Until step 6 there is no other backup.

## What changes

**Kind.** Every pet is a dog or a cat. Pets that exist already become dogs. The kind can be changed later, and changing it touches no records.

**Words**
- The tab, the settings and every general text say `pet`. A text about one pet uses its name.
- A group of one kind says its kind: `Both dogs`, `All 3 cats`. If it is only some of them, it lists the names.
- The line under a name starts with the breed, or with `Dog` or `Cat` if there is none: `Cat, female, about 5 years`.

**Shared meds.** Meds are joined into one row, with one `Mark given`, only for pets of the same kind. A dog and a cat never share a row, even if their med has the same name and date. Some flea and tick products for dogs are toxic to cats, so one tap must never cover both. Test this on the server and on the screen.

**Vaccines.** Nothing in the code may assume which vaccines a pet gets. The app suggests none and gives no advice about them.

## Choosing a pet

| Pets | Profile and Proof | Forms |
| --- | --- | --- |
| 1 | The name, with no choice | No choice |
| 2 | As now: both names in 40px and the large face | As now: two large faces |
| 3 or more | A row of faces, then the name in 40px. No large face. | The same row of faces |

**The row of faces.** A 44px face on a 60px disc, with the name in 14px below. The chosen one has its color on the disc and a 1.5px ring. The row scrolls sideways if it doesn't fit, and scrolls by itself so that the chosen one is in view. It never wraps. A name that is too long ends in an ellipsis here, because it is written in full below. On Proof the disc is see-through, and the ring is `--text`.

The order is the same everywhere: the order in which the pets were added.

**Today.** Tiles are in two columns. With more than six pets, show those with something overdue, or with no date, first.

**Settings.** With one or two pets, as now. With three or more, each pet is a card that is closed: face, name and `2 vaccines, 1 med`. Opening it shows its vaccines and meds, `Add a vaccine or med` and `Edit Mozzie`. A form that has something typed in it keeps its card open.

**Adding a pet.** `Dog` or `Cat` first, then a large preview, the name, the color, and the other fields as they are now. A new pet gets the first color that no other pet has. Setup asks the same.

**Archived pets.** Archiving, restoring and deleting work as they do now, for any pet.
- They don't count: not in the number of pets that decides the layout, not in `All 3 cats`, and not when a new pet gets its color. After a restore, two pets can have the same color.
- Restoring puts a pet back in its old place in the order.
- In Settings a row has the 44px face, the name with the breed below it, and `Restore`. The face and the words are the link. With one or two pets the row looks the same.
- With no pet left except in the archive, every screen still leads to Settings.
- The questions before archiving and deleting say `pet`: `You will no longer see this pet or its reminders`.

## Faces and colors

There is one drawing for dogs and one for cats, each filled with the pet's color. They are in `PetsForm`. The person picks a color, not a face.

**The easter egg.** Four pets have a face of their own, drawn from photos: Takumi and Enzo if the pet is a dog, Mozzie and Aston if it is a cat. A pet gets one when its name and kind match.
- Capitals and spaces around the name don't matter. A dog named Aston gets the plain dog, and so does a dog named `Takumi 2`.
- It can't be picked, and nothing in the app mentions it. On the form it simply appears in the preview when the name is typed, and goes again if the name changes.
- It goes by the name each time a face is drawn, as `DogFace` does now, so nothing about it is stored. Renaming a pet can gain or lose it.
- Until a color is picked by hand, these names also suggest one: Takumi Orange, Enzo Tan, Mozzie Blue and Aston Gold.
- The color doesn't fill these faces. It still sets the disc, the weight line and the top of Proof.
- All four are in `PetsToday`. The drawings of Takumi and Enzo are new and replace the ones in the app. Enzo's and Aston's coats are lighter in `PetsTodayDark`, so that they show on black. Keep the details: Aston's off-center blaze, black nose and black chin, Mozzie's half-closed eyes, the snow on Takumi's nose, and Enzo's uneven folded ears and grey collar.

| Color | Coat | Ears and markings | Muzzle | Line, light | Line, dark | Disc, light | Disc, dark |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Orange | `#E58E3C` | `#D97B2B` | `#FFF4E6` | `#C2660F` | `#FFB36B` | `#FFD9B0` | `#4A3115` |
| Tan | `#A98068` | `#7A5442` | `#E9D3C6` | `#9A6A52` | `#D9B5A2` | `#EBD5CA` | `#3E2D26` |
| Gold | `#D9AE48` | `#AD8226` | `#FBF0D0` | `#86660E` | `#EBC765` | `#F6E5B4` | `#42350F` |
| Blue | `#8A9CB0` | `#62748A` | `#E2E9F0` | `#54708E` | `#A9BFD6` | `#D3DFEB` | `#2A3746` |
| Mauve | `#AC8FAA` | `#835F80` | `#F1E4F0` | `#85607F` | `#D3B0CF` | `#EBDAE9` | `#3E2C3C` |
| Gray | `#8D9492` | `#626967` | `#E6EAE9` | `#5E6866` | `#B4BDBA` | `#D9DFDD` | `#2F3836` |

On Proof the top of the page uses the color's disc in dark. In light it uses these:

| Color | Header | The other name, with two pets |
| --- | --- | --- |
| Orange | `#FFB36B` | `#7A4A17` |
| Tan | `#D9B5A2` | `#6A4636` |
| Gold | `#EBC765` | `#5E4A0C` |
| Blue | `#B9CBDD` | `#40566E` |
| Mauve | `#D9BCD6` | `#633F5E` |
| Gray | `#C3CBC9` | `#474F4D` |

- Put them in `tokens.css`, by color and not by pet: `--orange-line`, not `--takumi-line`. They replace the tokens named after Takumi and Enzo.
- Takumi becomes `Orange` and Enzo `Tan`, so that they look as they do now. A pet from before with another name becomes `Gray`.
- Store the color's name, not its value.
- A color never carries a meaning by itself. The name is always beside it.
- The picker's buttons are 48px and each has its color as its label. The name of the chosen one is written below.

## Data

- Rename the tables, columns, API and addresses from `dog` to `pet`: `/api/pets`, `/pets/1`, `pet_id`. Add `kind` and `color`.
- Read the note about `NEVER_REUSE_IDS` in `models.py` before writing the migration. Renaming a table in place keeps its ids. Rebuilding it can lose them.
- Every record, file and id must be the same after the migration. Test it on a database that has some of everything, and count the rows before and after.
- An old address such as `/dogs/1` leads to the new one, because it can be a bookmark.
- **On the phone:** proof that is saved offline must stay readable until the new version has saved its own. Losing it at the groomer is the worst thing this stage could do. Test an update from the old version, including opening it offline right after. A form left half filled may be dropped, but must not cause an error.
- **An older version still open:** a phone can have the old app open while the server already has the new one. It must show that something is wrong and keep what was typed, never save to the wrong place. Say in the plan what it will show.
- **Summary:** `GET /api/summary` sends `pets` instead of `dogs`, and the kind of each. Home Assistant doesn't read it yet (phase 3), so this is the cheapest time to rename it. An item has a `kind` too, vaccine or med, so call the pet's `species` there if the two are easy to mix up.
- **Leave alone:** the `calendar_feed` table, and `shot` as the stored value for a vaccine.

## Tests

- One, two, three and seven pets, on Today, the profile, forms, Proof and Settings, in both themes, at 320px and at 200% text.
- A dog and a cat that have a med with the same name and date.
- Every easter egg name, in capitals, with spaces, with the wrong kind, and typed past (`Astonish`).
- Seven pets with names of 100 characters.
- Archive one of three pets, and Today, Proof and Settings go back to the layout for two. Restore it, and they return.
- An archived cat can be deleted by typing its name, and its easter egg face shows there too.
- With two dogs, the screens look the same as before, apart from the words.

## When it is done

- `SPEC.md`: it says "two dogs, Takumi and Enzo" at the top. Make it any number of dogs and cats, and update the API, Screens and Offline sections.
- `STYLE_GUIDE.md`: say `pet` where it means any pet, replace the color tokens, and move the sections "Choosing a pet" and "Faces and colors" into it.
- `NOTES.md`: say `pet` where it means any pet, and add what is easy to break. Meds are never joined across kinds.
- `PROMPT.md`: take R9 out of the table of stages.
- Then delete this file.

## Drawings

All are in `mockups/redesign/`, with a `Dark` version of each: `PetsToday`, `PetsProfile`, `PetsAdd`, `PetsProof`, `PetsSettings`, `PetsForm`. `PetsSettings` has an archived dog.
