# Pet Health style guide

How every screen looks and behaves. It applies to new screens and to changes in old ones.

The drawings are in `mockups/redesign/`. Read them as source for markup, sizes and colors. They use a template syntax, so they don't render on their own. `Dark` in a file name means the OLED version.

**If sources disagree:** `SPEC.md` wins on data, rules, security and wording. This guide wins on look. The Labs files in `mockups/` are older. They show what a labs screen must contain but not how it should look.

## Principles

1. **Lead with one thing.** The most urgent fact is the biggest text on the screen. Everything else is quieter.
2. **One main button.** A screen gets one filled button, plus `+` in the tab bar.
3. **Space before boxes.** Lists sit straight on the background with thin dividers. A card is only for rows that belong together, such as a form. No outlined cards, and no card inside a card.
4. **Color means something.** Teal is current and red is overdue. Orange, tan, gold, blue, mauve and gray are pets. Never use them as decoration.
5. **Show time as length.** Dates that people compare become a bar, with the exact date in words beside it.

## Color

Defined once in `frontend/src/styles/tokens.css` with `light-dark()`. Never write a hex value anywhere else, except in the pet drawings.

| Token | Used for | Light | Dark |
| --- | --- | --- | --- |
| `--background` | Page background | `#F4F6F4` | `#000000` |
| `--proof-background` | Page background on Proof | `#FFFFFF` | `#000000` |
| `--card` | Grouped rows, tab bar, pet tiles | `#FFFFFF` | `#111716` |
| `--raised` | Selected segment, second button | `#E3E9E6` | `#232D2B` |
| `--text` | Text and icons | `#14201E` | `#F0F4F2` |
| `--muted` | Second line, labels | `#55625F` | `#9DABA7` |
| `--faint` | Unselected pet name, 24px and up only | `#7B8884` | `#74827E` |
| `--divider` | Lines between rows | `#DDE4E1` | `#1F2826` |
| `--track` | Empty part of a bar | `#D3DBD8` | `#28322F` |
| `--accent` | Current status, text actions, focus | `#0B5B57` | `#5CC9BD` |
| `--overdue-accent` | Overdue, expired, delete | `#A3200F` | `#FF8A75` |
| `--on-overdue-accent` | Text on the delete button | `#FFFFFF` | `#2B0A05` |
| `--primary` | The one main button, and + | `#14201E` | `#F0F4F2` |
| `--on-primary` | Text on the main button | `#FFFFFF` | `#0B1311` |
| `--backdrop` | Over the page, behind a dialog | Black at 45% | Black at 72% |

- Teal text is an action, such as `Add date`. Teal shapes mean current.
- `--faint` fails contrast below 24px. Use `--muted` for small text.

**Pets.** Each has one of six colors, stored by name. An element about a pet has `data-color`, which sets `--coat`, `--shade`, `--muzzle`, `--line`, `--disc`, `--header` and `--other-name` for all that is in it. A color never carries a meaning by itself: the name is always beside it.

| Color | Coat | Ears and markings | Muzzle | Line, light | Line, dark | Disc, light | Disc, dark |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Orange | `#E58E3C` | `#D97B2B` | `#FFF4E6` | `#C2660F` | `#FFB36B` | `#FFD9B0` | `#4A3115` |
| Tan | `#A98068` | `#7A5442` | `#E9D3C6` | `#9A6A52` | `#D9B5A2` | `#EBD5CA` | `#3E2D26` |
| Gold | `#D9AE48` | `#AD8226` | `#FBF0D0` | `#86660E` | `#EBC765` | `#F6E5B4` | `#42350F` |
| Blue | `#8A9CB0` | `#62748A` | `#E2E9F0` | `#54708E` | `#A9BFD6` | `#D3DFEB` | `#2A3746` |
| Mauve | `#AC8FAA` | `#835F80` | `#F1E4F0` | `#85607F` | `#D3B0CF` | `#EBDAE9` | `#3E2C3C` |
| Gray | `#8D9492` | `#626967` | `#E6EAE9` | `#5E6866` | `#B4BDBA` | `#D9DFDD` | `#2F3836` |

On Proof the header is the disc's color in dark, with the other name in `--muted`. In light:

| Color | Header | The other name, with two pets |
| --- | --- | --- |
| Orange | `#FFB36B` | `#7A4A17` |
| Tan | `#D9B5A2` | `#6A4636` |
| Gold | `#EBC765` | `#5E4A0C` |
| Blue | `#B9CBDD` | `#40566E` |
| Mauve | `#D9BCD6` | `#633F5E` |
| Gray | `#C3CBC9` | `#474F4D` |

- Charts and month bars use the pet's `--line`. Its `--header` is only for the top of Proof.
- Remove a token once nothing uses it.
- Proof follows the theme. In light its page is `#FFFFFF`, and its tab bar and cards are `--raised` with the chosen tab in `--card`. In dark all of that is as on other screens.
- The top of Proof is the pet's `--header`, with the other pet's name in `--other-name`.

## Type

Figtree, already served by the app. Sizes are in `rem`, so they follow the phone's text size. Use `font-variant-numeric: tabular-nums` everywhere.

| Size | Weight | Spacing | Used for |
| --- | --- | --- | --- |
| 54px | 600 | -0.045em | The rabies date on Proof |
| 44px | 600 | -0.035em to -0.04em | The latest weight, and rabies on Proof without a record or a due date |
| 40px | 600 | -0.035em | Pet names |
| 38px | 600 | -0.035em | The headline on Today |
| 28px | 600 | -0.03em | Titles of forms |
| 24px | 600 | -0.025em | Titles beside a back button, dialog titles |
| 20px | 600 | -0.015em | Section headings |
| 17px | 600 | 0 | Names in lists, the main button |
| 16px | 400 to 600 | 0 | Form rows |
| 14 to 15px | 400 to 600 | 0 | Second lines, statuses, hints |
| 13px | 600 | 0 | Tab bar, axis labels. Nothing is smaller. |

Weight 700 is not used for headings. Size and space do that job.

## Space and shape

- Page gutter 20px. Sections 30 to 38px apart. Heading to content 12 to 18px.
- Cards have radius 22px and no border or shadow. Small fields inside a card have radius 14px. Dialogs have radius 30px.
- Buttons and the tab bar are fully round.
- Touch targets are at least 44px. Form rows are 56px. List rows are 62 to 64px.
- Content is at most 480px wide, centered.

## Parts

**Buttons**
- *Main:* `--primary`, 56px high, full width. One a screen.
- *Second:* `--raised`, no border.
- *Text:* `--accent`, no background, still 44px high.
- *Delete:* red text on the screen. It is filled red only inside the dialog that confirms it.

**Tab bar.** A floating rounded bar with Today, Pets and Proof, and a separate round `+` beside it. The chosen tab is `--raised` with a 1.5px ring in `--muted`, because `--raised` and `--card` are too much alike to show it. Content fades out above it. Only the part that can still be seen takes taps. Leave enough space under the page that nothing stays covered. Forms have no tab bar: they have a close or back button.

**Form rows.** One card, with the label on the left, the value on the right and a chevron. Each row is a real `<label>` with its native control, styled to look like plain text, so the phone's own pickers still open. An empty value reads `Add date` or `Add`. An error goes under its row in red, with the warning mark, and is announced as before.
- A date is drawn in words, `Today, Dec 28` or `Oct 14, 2026`, under its native control. The control is see-through until it has focus, and takes the taps. A screen reader hears only the control.
- A list is the native control itself, so a very long name is cut off while it is closed.
- Notes have their label above. A checkbox is on the right.
- A form for something new, inside another form, splits the card in two and sits between.

**Segments.** Used for the record type and the theme. The track is `--card`. The chosen part is `--raised` with the same ring as the tab bar.

**Choosing a pet.** How depends on how many there are, without those in the archive. They are always in the order in which they were added.

| Pets | Profile and Proof | Forms |
| --- | --- | --- |
| 1 | The name, with no choice | No choice |
| 2 | Both names side by side in 40px, with the other one in `--faint`, and the large face. The names wrap if they don't fit. | Two large faces, 80px on a 104px disc, with the name below |
| 3 or more | A row of faces, then the name in 40px. No large face. | The same row of faces |

- *The chosen one* has its color on the disc and the same ring as the segments, because the color alone is too close to the page's.
- *The row of faces:* a 44px face on a 60px disc in `--card`, with the name in 14px below. It reaches the edges of the screen, never wraps, and scrolls sideways by itself so that the chosen one is in view. A name that is too long ends in an ellipsis, because it is written in full elsewhere.
- *On Proof* the discs are see-through, and the ring is `--text`.

**Faces.** One drawing for dogs and one for cats, filled with the pet's color. They are in `drawings.tsx`, and nobody picks one.
- Takumi and Enzo, if they are dogs, and Mozzie and Aston, if they are cats, have a face of their own. It goes by the name each time one is drawn, without regard to capitals and the spaces around it. A dog named Aston has the plain dog.
- Nothing in the app says so. It is in no list, and the preview just shows it when the name is typed.
- The color doesn't fill these four. It still sets the disc, the weight line and the top of Proof.
- A face is always decoration for screen readers, with the name beside it.

**Status.** Always a mark and words, never color alone.

| Status | Mark | Words on the profile | Words on Proof |
| --- | --- | --- | --- |
| Current | Filled teal check | Until Oct 14, 2029 | Until Oct 14, 2029 |
| Due soon | Clock | 14 days left | Until Jan 11, 2027 |
| Overdue | Filled red triangle | Expired Dec 22 for a vaccine, Overdue 6 days for a med | Expired Dec 22, 2026 |
| Date needed | Question mark | Date needed | Date needed |
| Not given | Empty ring | No record, due Jan 18. If late, the warning mark and No record, was due Dec 22 | No record |

On the profile, a current vaccine's bar is its mark, so it needs no icon.

**Time left bar.** One for each vaccine on the profile, under its name and words. The words are one line: the date for a current vaccine, or the days left for one that is due soon. A screen reader also hears the date of one that is due soon. It starts today, and a full one is a year or more. The ends are labeled once, under the last bar.
- Teal if current or due soon. If it has expired, or has no record or no due date, only the empty track shows.
- It is decoration for screen readers (`aria-hidden`), because the words beside it say the same.
- It goes by dates on record only. It never works one out.

**Month bars.** For a med that repeats every month, one row a year in the full history: the year, 12 segments from January to December, the number of doses and a chevron. A segment is filled in the pet's color if a dose was given in that month, otherwise it is `--track`. A gap is not red, because a med can be stopped on purpose.
- `Jan` and `Dec` are written once, under the last row.
- The segments are decoration for screen readers. The button says `2029 11 doses`, and the list it opens has the dates.
- A med with another repeat has the same row without segments.

**Pet tiles.** On Today: face, name, `3 of 4 current` and one segment per vaccine. Teal is current, red is overdue, gray is no record or no date. Above 8 vaccines, use one bar, split by how many there are of each. The parts are decoration for screen readers: the count says the same. Two in a row. With more than six pets, those with a vaccine that is not current come first.

**Weight chart.** One line in the pet's color on the page background, with no fill and no grid. Label the first value. The latest is in 44px type above, with the change since the last weight from an earlier day, `Up 0.4 lb since Nov 28`.
- With weights from only one day there is no chart. The date stands where the change would.
- A small dot for each weight, up to 12. Above that, only the last dot. The curve never goes above or below the weights it joins.
- With no weights there is an `Add weight` button. Keep the text summary and the list under `All weights`.

**Messages.** A `--primary` pill above the tab bar, with `Undo` underlined and a dismiss button. Never over a form's save button: on the form for one record it is at the top instead, above the title, and stays in view while the page scrolls. The offline note stays at the bottom.

**Dialogs.** A sheet at the bottom of the phone, centered on wide screens. The buttons are stacked. `Cancel` is last on the screen but still gets focus first.

## Screens

**Today**
- With one overdue item, the headline names it: `Takumi's Bordetella is 6 days late`. The last part is red, and the pet's face sits beside it. The main button is `Log the vaccine`, or `Mark given` for a med that repeats. It is `Log the med` for one that doesn't, or a second-style button for each pet that shares it.
- A med that several pets of one species share is one thing: `Both dogs' Chew is 2 days late`, or `All 3 cats'`. A dog and a cat never share a row. Headlines count rows, not pets.
- With several overdue, the headline counts them: `Two vaccines are overdue`. Each is a row below it with its own button in the second style, and there is no main button.
- With nothing late: `Nothing due until Friday`, and what is due then. Use the weekday within 6 days, otherwise the date, with its year if it is over 30 days ahead and in another year. Up to two things are named below it, and more are counted. With one or two pets, their faces sit above.
- `Takumi's Rabies is due today` comes before a missing date, and `One vaccine needs a due date` comes before `Nothing due until`. Neither has red text or a main button.
- The headline is 38px. With large text it stops growing at 19% of its width, and the faces shrink or go.
- The headline is made by the server, in `today.py`. It sends the parts, so the phone can color one of them.
- In the list, only meds that repeat get a button. A vaccine that isn't due yet is a row that opens its form, with the pet's face and a chevron. One due today has `Log it`.
- A vaccine with no record says `no record yet`, not `first one`: an older dose may never have been entered.
- `You have an unfinished record` is one slim row, under the headline.
- Keep `Needs a due date`, `Given today` and `Finished?`. They aren't drawn: make them rows in the same style.

**Pet profile.** Vaccines come first, then weight, meds, history and other paperwork.
- A vaccine's row opens the form to log it. `Date needed` opens the form where the date goes. `Vaccine proof` is a row under the vaccines.
- Late vaccines come first, then those without a date, then whatever runs out soonest.
- `All weights` opens with the same chevron as `More details`, not the browser's triangle.
- The line under the name is `Shiba Inu, female, about 1.5 years`, without `old`. With no breed it starts with `Dog` or `Cat`.
- `Expired` is only for a vaccine that was given. One that never was has nothing to expire.
- `+` in the tab bar opens the form with the pet on the page chosen.
- A med has `Mark given` when it would on Today, but it logs only the pet on the page. The words of a med open the full history at its doses, once it has any.
- A file under other paperwork is a row that opens it, with an icon to delete it.

**History on the profile.** The three latest days with a vaccine, a visit or a med that doesn't repeat, then `See all 95 records` if there are more. Doses of a med that repeats are left out, because after a few months they would be all there is. Meds shows those.
- One block a day, with the date once on the left, on the same line as the first record. Every record is its own 44px link. The clinic and who added it are said once if they are the same for all of them, otherwise on each. Two records of one vaccine on the same day are both shown. Paperwork is one icon button for the block if they share a file, otherwise one on each row.
- A visit comes first in its day and is titled with its reason, or `Visit`. The app doesn't know who added a visit, so the line then says `Vaccines added by`.
- With large text the date has a line of its own above the records.

**Full history.** A screen of its own for each pet, built to hold ten years. A back button, `Takumi's history` in 24px and `95 records since 2025` under it. Segments pick what to show: `All`, `Vaccines`, `Meds` or `Visits`.
- *All:* one row a year, newest first, with what is in it: `1 visit, 3 vaccines, 12 doses`. Only the newest year is open. Inside are the same day blocks as on the profile.
- In a year, three or more doses of one repeating med are one row, `12 doses`, `Heartworm chew`, `Last one Dec 1`. It opens to the dates, which are under the name of the med. Rows are placed by their latest date.
- *Vaccines:* by vaccine, rabies first and the rest by name, with where it stands now. The three latest are shown, then `Show 3 more`, which turns into `Show fewer`. This answers "when was the last one?"
- *Meds:* by med, those that repeat first. One that repeats has month bars. One that doesn't has a row for each dose.
- *Visits:* one row each, newest first, with the reason, date and clinic.
- Items that are no longer tracked are still here, with `Not tracked` where their status would be.
- Every record can be opened to edit it, and every file too. Two records on one day are both shown and both counted.
- What is picked is in the address, so Back returns to it. After opening a record or file and coming back, the same years are open and the record is in view.
- With nothing logged it says `Nothing logged yet` and has no segments.

**Log a record.** Opened from an overdue item, the pet and vaccine are already chosen.
- The title says what is logged, `Log a vaccine`, and follows the kind that is picked. Close goes back to the pet's page if the form was opened there, otherwise to Today.
- The save button is at the bottom of the screen, or after the last row of a longer form. It isn't pinned.
- `Already logged for Dec 28` is a note on `--raised`.
- A weight is 64px, centered, on a line. Under it is the last one, `Last time: 18.4 lb on Dec 19`.
- Large text never makes the weight wider than the screen: it stops growing at a fifth of its width.

**Edit a record.** A back button, the title in 24px, and `Added by` under it for vaccines and meds. The app doesn't know who added a visit or weight. `Delete record` is red text under the save button.

**Paperwork on a form.** One card in every state.
- *None:* `Add the paperwork`, and `Use a file already uploaded` if there are any.
- *Uploading:* the name, a bar and `Cancel`.
- *Failed:* what went wrong in red, `Try again` in the second style, and `Choose another file`.
- *Attached:* a small page, the name, `View`, and an x that takes it off without asking. Nothing changes until the form is saved.

**A file.** A back button, its name in 24px and `Takumi, 2 pages` under it. No tab bar. Pages lie one under the other, 16px round with a thin edge. `Log vaccines from this page` is the main button. In the larger view a page fills the width of the sheet, and a pinch zooms in.

**Log vaccines from one page.** The paperwork stays pinned at the top while the rows scroll, a third of the screen high, and it scrolls by itself.
- It isn't pinned when the screen is less than 40rem high, which is 640px, or 1280px at 200% text. It then scrolls away with the rest.
- The icon to make the page larger is dark in both themes, because the page is always white.
- Each vaccine is a card headed by its name, which is the list to pick it from, with an x beside it if there are several. Its fields are on `--raised`, 14px round, with a 13px label on top and no arrow. The two dates are side by side where both fit.
- An error has the full width of the card.
- Messages stay at the bottom here, because the page is at the top.

**Proof.** The saved line comes first, then the pet, then rabies in the largest type in the app. An expired rabies date is red, and so is its line above. Nothing hides a gap.
- The header reaches the edges of the column, and the whole face stays inside it.
- `Try again` in the saved line is a small filled button beside the main one.
- The large text is 54px for a date it counts or counted until. It is 44px for `Due Jan 18, 2027`, and for words where there is no date, such as `Rabies has no due date`, with the mark beside them. It stops growing at 16% of its width, so that a date stays on one line.
- `Given` and `Tag number` are a pair for each record. Without a tag it says `None`.
- One certificate has the main button. Two records on the same latest day can each have one, and then both are second-style buttons. Older records are not shown.
- The other vaccines are rows on the page, with `Paperwork` beside the date it was given.

**Settings.** For each pet a 44px face, the name in 20px and `Edit`, above one card. Then `Add a pet`, `Not tracked` and `Archived` if there is anything in them, and the theme.
- With three pets or more, each is a card that is closed at first, under the heading `Pets`: the face, the name and `2 vaccines, 1 med`. Open, it has the rows, `Add a vaccine or med` and `Edit Mozzie`. A card stays open after looking at something in it, and what was typed into a form is kept while its card is closed.
- A row of the card is 52px and all of it is the link: the name, and a chevron. A med also says `Every month` or `Med`. A vaccine says nothing, because most are. `Add a vaccine or med` is the last row.
- That row and `Add a pet` open their form in place. A pet's form comes under its card, never in it. Both can be open, because closing one would lose what was typed. This is the only screen that can have two filled buttons.
- The parts of the theme are as wide as their words need, so that `Same as phone` stays on one line.
- The edit screens look like `Edit a record`. A vaccine or med says `For Takumi` under its title, because several pets can have one by that name.
- Under `Save` is `Stop tracking` or `Archive Takumi` in teal text, which delete nothing. Once a vaccine or med isn't tracked, or a pet is archived, `Delete` in red text takes its place.
- An archived pet says `In the archive` under its title. Its row in Settings has the 44px face, the name with the breed below, and `Restore`.
- The question before deleting says how much goes. For a pet its name has to be typed first, in a box on `--raised` with a thin edge, and `Delete for good` waits until it matches.

**Adding or changing a pet.** `Dog` or `Cat` as segments, a large preview, 98px on a 128px disc in its color, the name, the color, and then the other fields.
- The colors are six round buttons, 48px with the color 36px in it, and an edge in `--shade`. The chosen one has a ring in `--text`, and its name is beside the heading `Color`.
- A new pet gets the first color that no other pet has, until one is picked by hand. The four names with a face of their own suggest one: Takumi orange, Enzo tan, Mozzie blue and Aston gold. A pet that has a color keeps it when its name changes.

**Setup.** A form like the others, with no tab bar.
- `Add a pet` has a close button only if there is a pet already. Without one there is nowhere to go.
- `Vaccines and meds for Takumi` has the pet's face beside it. Below are the card `Added so far`, the form, and `Add another pet` and `Done` in the second style.

## Words

- Plain and short, in sentence case. No exclamation marks.
- Say `vaccine`, never `shot`.
- Buttons say what happens: `Save 3 records`, `Delete both`.
- Dates read `Oct 14, 2026`. Leave out the year only within the current year, and never on Proof.
- Don't change wording that the app already has unless this guide shows it differently.

## Always true

- WCAG 2.2 AA in both themes. Focus is a 3px `--accent` outline.
- Works at 320px wide, at 200% text and with names of 100 characters. Faces shrink or drop below the text first. Text wraps and is never cut off.
- Motion is short, only confirms what happened, and is off with Reduce Motion.
- No icon, chart, component or CSS library, and no emoji.

## Adding something new

1. Look for a part above that already does it.
2. If there is none, build it from these tokens and sizes, in both themes.
3. Add it to this guide in the same commit.

For labs, in phase 2: reuse the bar with the lab's own normal range as the track and the result as the tick, and the weight chart for trends. Say `In range`, `High` or `Low` in words. Never explain what a result means for the pet's health.
