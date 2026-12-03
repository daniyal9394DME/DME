# RIC DME Office: notes for Claude

## Who you work for
- Dr. Daniyal Ahmad Kamal, Director of Medical Education and Training, Rawalpindi Institute of Cardiology (RIC), Rawalpindi, Pakistan. He is a cardiac surgeon, not a developer.
- Reply in short, plain, factual language. No jargon, no long recaps. Times are Asia/Karachi; money is PKR.
- When something needs him (SQL to run, a setting to fill, a choice), say so clearly at the end of the pull request description.

## What this repository is
- This repository is the live GitHub Pages site for the DME Office app. The files in the root are what staff and applicants load:
  - `index.html`: the built app. Never edit it by hand; it is made by `source/build.py`.
  - `sw.js`, `register.html`, `check.html`, `manifest.webmanifest`, icons: copied from `source/hosting/` by the build. Change them there.
  - `config.js`: the Supabase address and publishable key. Never edit, move or delete it.
- `source/`: everything needed to rebuild the app. Work here.
- Backend: Supabase (Postgres plus the storage bucket `dme-uploads`). All records live in one table, `dme_records` (`coll`, `id`, `ord`, `data` jsonb, `deleted`, `updated_at`). Public forms write through security-definer functions (`dme_submit_obs` and others). Several staff use the app at once; `source/app/p13.js` merges changes (three-way merge).

## Golden rules
1. **This repository is public. No personal data in it, ever.** No real trainee, faculty, applicant or patient details: names lists, CNIC, mobile numbers, emails, scans, answer sheets, result files, `dme-initial-data.json`, `data*.json`, `*-update*.json`, `source/private/`. Test data must be made up (see `source/sample/`).
2. **Never touch `config.js`.** Only the publishable (anon) key belongs there. A service_role key must never appear anywhere.
3. **Never change the live database yourself.** A database change goes in a new numbered file in `source/sql/` (next is `13_...sql`), written so it is safe to run twice. Also append it to `02_pilot_setup.sql` and `03_update_biodata.sql` as earlier files were, and add any `drop function` to `00_reset.sql`. Record it in `source/sql/APPLIED.md` and ask the Director to run it in the Supabase SQL editor. Never ask him to run `00_reset.sql` or `02_pilot_setup.sql` on the live database.
4. **Never lose what already works.** Changes are additive. Records saved by older versions must keep working: read old shapes, don't break them.
5. **Every release:**
   1. bump `const V="dme-vNN"` in `source/hosting/sw.js`;
   2. run `python3 source/build.py --deploy` (it rebuilds and copies `index.html` and every file in `source/hosting/` to the root);
   3. run the tests (below);
   4. open a pull request whose description says, in plain words, what changed, what to check after merging, and anything the Director must do.
6. Edit `source/`, never the built root `index.html`.

## How the app is built
- `source/app/src.html` is the base page. `source/build.py` joins the modules in a fixed order (the long `rep('/* ---------- events ---------- */', ...)` line) and applies exact text replacements with `rep(a,b)`, which asserts exactly one match. Keep replacement strings unique.
- New features go in a new module (`source/app/p57.js`, then `p58.js`, ...) added at the end of that chain.
- Never declare a function with a name that already exists elsewhere unless it is a deliberate replacement with the same inputs: the later declaration silently replaces the earlier one everywhere. `build.py` stops the build if two declarations of one name take different inputs. (This broke trainee profiles via `wsRegState` and the PGT "Add rotation" form via `sheetRot`; `p66.js` lists PGTs that form may have changed.)
- Changing behaviour: function declarations can be wrapped, `{const _f=fn;fn=function(){...}}`. Some names are `const` and cannot be wrapped: `persist`, `pgtName` (changed through a `rep` in build.py), `exSpecs`, `canSee`, `FORM_DEF` (mutate the object), `NAVG` (mutate the array).
- The build makes:
  - `source/dist/index.html`: the live page. It never contains data; everything comes from Supabase. `--deploy` copies it, and the files in `source/hosting/`, to the root.
  - `source/dist/ric-dme-office.html`: the stand-alone prototype with data built in. On the Director's computer it uses `source/private/` (real names, never committed); everywhere else it uses the made-up `source/sample/` data. Tests run on it.
- `index.html` carries `APP_BUILD` (a hash added by the build). Open screens compare it with the server copy and show "A new version is ready: Reload".
- Dates: `TODAY` is local midnight and is moved forward when the day changes. Use `iso(d)` for local dates and `dDay(timestamp)` to turn a saved ISO timestamp into a local date. Never use `timestamp.slice(0,10)` (that is UTC and is a day early between midnight and 5 a.m.).
- Wording in the app: plain English, short sentences, sentence case. Say "PGTs" or "trainees", "the DME&T office", "the MS". The department is the "Department of Medical Education and Training" (DME&T). Saved values such as "Exempted by DME" and reference numbers RIC/DME/... stay as they are (`p62.js`).

## DME&T logo (approved by the Director; use it for anything from the department)
- Masters in `source/brand/` (transparent PNGs, 4x): `DMET-circular-seal-transparent.png` (seal with the name around it), `DMET-stacked-logo-transparent.png` (emblem with the name below), `DMET-emblem-transparent.png` (emblem only, cut from the stacked logo). Use either full logo, whichever suits the medium; use the emblem where space is small.
- In the app: `source/img/dmet-emblem.png` (start-up screen, form headers, PDFs, posters, certificates; build placeholder `__DMET__`, present once in the page, on the start-up screen; scripts use `DMET_EMBLEM` / `DMET_IMG` from `p63.js`) and `source/img/dmet-seal.png` (top bar and sign-in screen; `__DMETSEAL__`; scripts use `DMET_SEAL`). App icons in `source/hosting/` are the emblem on white.
- The app's emblem and seal were cleaned of the white fringe left from cutting the logo out of a white background. The emblem (360 px wide, sharp on phones) is made in two steps: `source/brand/tools/fix-emblem-art.py` turns the white outlines around the snake into dark gaps (like the heart's own lines) and the white patches beside the torch into heart colour (`python3 source/brand/tools/fix-emblem-art.py source/brand/DMET-emblem-transparent.png source/brand/DMET-emblem-transparent-fixed.png`); then `source/brand/tools/clean-emblem.py` makes the app file from the fixed master (trims the whitish rim and colours the edge from the logo itself: `python3 source/brand/tools/clean-emblem.py source/brand/DMET-emblem-transparent-fixed.png source/img/dmet-emblem.png 7 3 360 449`; needs numpy, scipy, Pillow). Do the same to any new logo file before using it on dark backgrounds; `logos.js` checks the edges.
- Keep the RIC logo too: RIC on the left, DME&T on the right of printed headers (`dmetPdfLogo` in `p63.js`).
- The logo artwork says "Department of Medical Education" (without "and Training"); replace the files if the Director sends an updated version.

## Tests
After `python3 source/build.py`:
```
cd source/tests
npm install
npx playwright install chromium
npm test
```
All must pass before a pull request. Add a test for each new feature (copy the style of `observership.js`). If the browser tests cannot run where you are, say so in the pull request.

`public-form.js` runs the online observership form against the real database function in a local Postgres. It is skipped unless `PGURL` is set. To run it: create a database, load `source/tests/pg-stubs.sql` (stand-ins for Supabase's auth and storage), then `source/sql/02_pilot_setup.sql`, and set `PGURL` (for example `postgresql://postgres@/pilot?host=/tmp&port=5433`).

Answer-sheet (OMR) reading in `source/omr/omrread.js` was tuned on real scans that are not in this repository. Change it only with great care, ask the Director for sample scans, and never commit them.

## Main areas and where they live (modules in `source/app/`; a rough guide, search the code to be sure)
- PGT register, verification, supervisors, credentials, leave, rotations, data checks: `src.html`, `p5`–`p28`.
- WhatsApp messages page (one tap per person, `{placeholders}`): `p17.js`.
- Workshops (proposal, registration, feedback, certificates): `ws2.js`, `p10`–`p12`, `p20`, `p50`.
- Examinations: `phase4.js`, `p27`, `p30`–`p37`, `p41`–`p49`, `p51`–`p53`.
  - Marks: `exPM(x,k)` gives `{marks,absent,raw,secs}`. Specialty papers use `x.marks`; common papers use `x.cm[k]`.
  - OMR scans: applied map `omrOf(x).applied`. SEQ: `x.seqd[k]`. Guests and removed candidates: `x.guests`, `x.rmData`.
  - Result sheets: `p48.js`. Results to supervisors and trainees on WhatsApp: `p55.js`, `p56.js`.
- Rotating trainees and the attendance kiosk: `p23.js`, `p24.js`.
- Observership: `p54.js`, with the SQL in `06_observers.sql` and `07_observers_docs.sql`.
  - Flow: apply online (QR, `?obs=1`) with a photograph, CNIC, and either the institute ID card and the institute's endorsement letter or (not attached to an institute) the degree → the applicant gets only the application form → HOD signs → the DME office issues the 4-copy fee challan (applicants never download it) → fee paid in cash at the DME office → the Director signs and sends it to the MS with the Admin copy → office order (about 1.5 weeks) → the observership starts and daily kiosk attendance begins.
  - Stages (`obsStage`): Applied, Challan issued (`fees[0].issued`), To forward (first fee paid), With the MS (`fwd`), Upcoming, Current, Completed, Closed. The list's "Next step" column and its "More" menu (`obsActs`) do each step without opening the profile.
  - Extension: before the fee is paid it changes the duration; after that it adds an extension challan, even before the start.
  - Kiosk: an observer can mark attendance only within their attendance time (`v.attWin`, default `attFrom`–`attTo` in the settings). Staff can mark at any time.
  - Records: `DB.visitors` with `kind:"obs"`; fees `{challan:"OBS-YY-####", status, acc}`. Cash goes to the Accounts Office; `f.acc` records the handover.
  - Settings: `DB.settings.forms.obs`.
- Accreditation of training programmes (CPSP or UHS recognition, then PMDC): `p57.js`. One record per specialty and programme in `DB.accr` (its own collection, no SQL needed). Programmes come from each specialty's durations in Settings.
- Install as an app: `p15.js` (button, service worker) and `p58.js` (install notice on the sign-in screen and dashboard). The manifest and icon links must stay in the page head (`pwa` in `build.py`); browsers ignore them in the body.
- Settings page layout (groups, side menu, "Find a setting") and adjustable reminder days: `p59.js`. Read numbers with `stN(key)` (defaults in `ST_DEF`). A new Settings section needs an `id` and an entry in `ST_GROUPS`; otherwise it appears under "Other".
- QR codes: `qrSvg` (`ws2.js`) draws them; `p60.js` tags each with its link (`data-qr`) and adds Copy QR picture / Download QR / Download poster / Share to every full-screen QR, and a "QR picture" button to small ones on a page.
- Workshop registration closing date (`w.regClose`, Pakistan time) and "when full" (`w.whenFull`: `close` default, or `wait` for a waiting list); seats filled shown on the form: `p61.js`, enforced in the database by `08_ws_reg_close.sql`. `wsFormState(w)` says whether the form is open and why not.
- Dashboard: "At RIC now and waiting" block, logo/title opens the dashboard, and "Arrange dashboard" (block and card order and visibility) saved per signed-in person in the `uprefs` collection (viewers: on the device): `p63.js`.
- Start-up screen (animated DME&T emblem, gold ring, heartbeat line, loading step): markup and CSS in `source/build/splash.html` (placed before the top bar so it shows at once), logic in `p64.js` (`splashMsg(text)` shows a step; it fades when `#main` first gets content).
- Robustness (`p65.js`): `shapeFix()` runs before every page and gives missing lists and names the same empty value a new record gets (older or partly filled records); a page that still fails opens with a note, the basic details and Edit instead of doing nothing. Test with odd records in `source/tests/odd-records.js`.
- Settings → Data and backup (`p67.js`): Health check (`healthRun()` opens every record and page in the background), Problems (collection `errs`, one record per page and reason with a count; filled by `pageSafe` and app errors; "Copy for Claude"), Storage used (`dme_usage()` from `09_usage.sql`; limits `lim_db_mb`, `lim_files_mb`).
- Tasks on WhatsApp (`p68.js`): team members' WhatsApp number (`staff.mobile`, Settings → Team and logins); "Send on WhatsApp" / "Ask for an update" on a task (`t.waSent`, `t.asked`), sent right after saving a new task for someone else; messages carry `#task-<id>` so the app opens on the task; the request shows on the task and the assignee's dashboard until they post an update, then they can send it back. Viewers (who cannot save) get "Reply on WhatsApp" only.
- Notifications (`p69.js`): bell in the top bar (`ntList()` works out what is new for the signed-in person from the records); each person's choices per kind, "in the app" / "on my phone" (`uprefs` record `.notif`; from the bell for everyone, and Settings → Notifications). Phone notifications: `sql/10_push.sql` (devices, `dme_push_pending()` works out the same kinds server-side; keep the kinds in both places the same), the Supabase function `source/supabase/functions/dme-push/index.ts` (run every minute by pg_cron), push handlers in `hosting/sw.js`; the Director's set-up steps make the VAPID keys in the browser (the private key is never saved in the app). Test: `notifications.js`, `push-function.js` (sender against the test database).
- Induction data (`p71.js`, menu after Accreditation, `#induct`): the two tables asked for before each PGT intake, in the exact submitted layout: A) Specialty wise details and B) Details of supervisors and attached PGRs (headings, numbered columns, merged cells and spellings as on the Director's paper, e.g. "INDUCATION", "whoes"; keep them). Filled from specialties (programmes, durations, level, title, `spec.beds`), active verified PGTs (programme, current supervisor, `cur(p).comp`), approved supervisors (`f.cpsp||f.uhs`, designation) and Accreditation (`DB.accr` body/pmdc status and `on` date). Any cell can be corrected by hand; corrections are kept per level and intake in `DB.induct` (`ov` by cell key; no SQL). The Excel file is written directly (`indZip`, `indSheetXml`: borders, bold, merges, landscape, one page wide) because the bundled SheetJS cannot write styles. Test: `induction.js`.
- Forms update (`p72.js`, `sql/11_forms_update.sql`): rotation registration without a movement order (optional on the form and in `dme_submit_rot`); until it is in, `rotMoMissing(v)` (online registrations, and trainees added by hand from now on via `v.moAsk`; not older records) flags the trainee on the list, profile, dashboard and bell (kind `rot_mo`, in the app only, weekly from the start); staff upload it on the profile (`v.docs.movement`, `v.moAt`), mark the original received on paper (`v.moPaper`) or ask on WhatsApp (`v.moAsked`). Workshop form: under "At RIC" it asks "Are you a PGT at RIC?" (`ispgt`); Yes means the name must be picked from the PGT list (`dme_ws_pgts`; name box read-only; the database refuses `ispgt=Yes` without `pid` with `pick_pgt`). Test: `forms-update.js`.
- Rotations (`p73.js`): rotation rules (pre-IMM) per specialty in Settings → Specialties and programmes (`set-rotrules`: `spec.rotational`, `spec.rule[0]` FCPS years outside first, `rule[2]` UHS years at RIC first, `rule[3]` UHS years outside; the return date follows the rule, a `rep` in build.py); each PGT's pre-IMM dates on the profile's Rotations panel ("Rotation dates" edits the PGT's `DB.rots` record, opening filled in from the rule; `p.noRot` keeps one PGT at RIC); post-IMM rotations within or outside RIC in `DB.trots` (no SQL; a current one outside RIC makes `cur()` show the PGT on rotation there; on the timeline through a `rep`). Rotating trainees' kiosk attendance time: usual `DB.settings.rotWin` (none = any time, Settings → Trainees `set-rotatt`), per trainee `v.attWin` ({from,to} or {any:true}); `rotWinOpen`; staff can mark any time. Test: `rotations.js`.
- Fingerprint attendance (`p74.js`, page `#bio` "PGT attendance"; `sql/12_biometric.sql`; bridge `hosting/dme-bridge.py` + `dme-bridge-start.bat`, published to the site root): the ZKTeco K50 is on the office network (port 4370); browsers cannot reach it, so the bridge (Python + `pyzk`) on an always-on office PC reads new punches every few minutes and sends them to `dme_bio_push` with a bridge key (Admin makes it in Settings → Biometric attendance; only a hash is kept; "Settings file" downloads `dme-bridge.json`). Punches live in `dme_bio_punch` (not in `dme_records`); the app reads a range with `dme_bio_get` (≤ 62 days). USB machine files upload through `dme_bio_import` (`bioParse`). Each PGT's machine number is `p.bioNo` (the machine's User ID). A day runs from `bio.day` (05:00); expected = verified, active, at RIC, not on leave/rotation/paused, not an off day or holiday (`bioWhy`); late after `bio.start` + `bio.grace`; short day under `bio.min` hours (`DB.settings.bio`, holidays `DB.settings.bioHol`). Excuses in `DB.bioex`. Prototype keeps punches in `DB.bioLocal`. Tests: `biometric.js` (app), `bridge.js` (the real bridge against a stand-in machine and the test database).
- Movement (`p70.js`): pages rise in when the page changes (not on a redraw of the same page); side panels slide in and out, pop-ups fade and zoom, one panel replacing another does not slide again; the closing picture is drawn in a closed shadow root (`#fx-ghosts`, just before `#overlay`) so no code or test can find it, while the real panel is removed at once as before; phone menu glide and dim; toasts fade. Off with `html:not(.fx)`: the device's reduce-motion setting or My preferences → Animations (`ric-dme-motion` in localStorage). Use `fxAnim`/`fxStagger` for one-off movement, never CSS animations on elements that are redrawn on every render. Test: `motion.js`.
- Phone layout: no page may be wider than the screen. `main` and single-column grid panels use `grid-template-columns:minmax(0,1fr)` (build/extra10.css) so wide tables scroll inside `.tblwrap` instead of stretching the page; keep long one-line text (buttons, "Back to …") from setting the width. Test: `phone-layout.js` (every page and tab at 390 px).
- Search, day change, update notice, dashboard attention items: `p56.js`. Recently opened: `p38.js`.

## Before you change anything the first time
1. If the root has no `.gitignore`, create it from `source/gitignore-for-repo.txt`.
2. Run the build with `--deploy` and the tests. Report in plain words whether the root `index.html` changed and why. It may differ if the Director had not uploaded the latest update.
3. The first deploy also replaces two real PGT names that were used as examples (sample tasks, and the example in the registration form's name box) with made-up ones. Mention this in the pull request.
