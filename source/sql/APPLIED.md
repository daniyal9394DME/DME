# Database scripts and whether they have been run on the live database

Run new scripts in the Supabase SQL editor (Supabase → your project → SQL Editor → paste → Run).
Never run `00_reset.sql` or `02_pilot_setup.sql` on the live database: they are for a fresh test database only.

| Script | What it does | Run on live? |
|---|---|---|
| 01_schema_phase1.sql | First tables and access rules | Yes |
| 03_update_biodata.sql | Bio-data form and later additions (kept up to date with every new script) | Yes (earlier versions) |
| 04_status_form.sql | Training status form | Yes, to be confirmed |
| 05_ws_pgts.sql | Workshop registration links to PGTs | To be confirmed by the Director |
| 06_observers.sql | Observership application form, challan numbers, 10 MB upload limit | To be confirmed by the Director |
| 07_observers_docs.sql | Observership form: photograph, institute ID card and letter (or degree); challan issued by the office. Repeats 06, so it can be run on its own | Yes (by Dec 2026) |
| 08_ws_reg_close.sql | Workshop registration: closing date, and the form closes when all seats are taken (unless a waiting list is chosen) | Yes (by Dec 2026) |
| 09_usage.sql | Storage usage in Settings (database and uploaded files, against the free-plan limits); sizes only | Yes (by Dec 2026) |
| 10_push.sql | Phone notifications: devices, what was sent, test messages; what is new for each person | Yes (Nov 2026; phone test worked) |
| 11_forms_update.sql | Rotation form: movement order optional. Workshop form: PGTs at RIC must pick their name from the list. Repeats 05 and 08, so it can be run on its own | Yes (Dec 2026) |
| 12_biometric.sql | Fingerprint attendance: punches from the machine (sent by the office computer's bridge with its key), machine names, bridge keys | Yes (Dec 2026) |
| 13_bio_names.sql | Fingerprint machine: names from the app sent to the machine (bridge 1.1); Start over (delete punches received so far) | Yes (Dec 2026) |
| 14_bio_people.sql | Fingerprint machine: staff and others on the numbers kept free (names sent to the machine); who has punched (to list PGTs not enrolled yet) | Yes (Dec 2026) |
| 15_bio_reset_fix.sql | Fix: "Start over" failed on Supabase (DELETE requires a WHERE clause) | Yes (Dec 2026) |
| 16_ws_fb_who.sql | Workshop feedback: participants enter the mobile number they registered with, so the office sees who has sent feedback (answers stay anonymous) | Yes (Dec 2026) |
| 17_training_feedback.sql | Anonymous feedback on training: PGTs rate their supervisor, department, teaching programme and wellbeing in rounds the office opens; the office sees who has responded, not who said what | Yes (Dec 2026) |
| 18_sup_feedback_bio_review.sql | Supervisors' feedback on their PGTs (link on WhatsApp; mobile number or CNIC on record); weekly attendance review by each department's focal person (link with its own key) | Yes (Dec 2026) |
| 19_ws_confirm_poster.sql | Workshops: registrants confirm their attendance themselves through a link on WhatsApp; workshop posters | Yes (Dec 2026) |
| 20_bio_machine_requests.sql | Fingerprint machine: requests from the app to the office computer (check now, machine information, remove a person, admin rights, restart, set the clock, clear old punches, start enrolment) | Yes (Dec 2026) |
| 21_bio_key_manage.sql | Fingerprint machine: delete an office computer that is switched off; download its settings file again (a new key; the old one stops when the new file is used) | Yes (Dec 2026) |
| 22_bio_fingerprints.sql | Fingerprint machine: which machine numbers have a fingerprint recorded (counts only; bridge 1.5); every settings file made again keeps working until one is used | Yes (Dec 2026) |
| 23_bio_punch_key.sql | PGT attendance: the check-in / check-out key pressed with each punch, as an extra clue for duty from punches (optional) | Yes (Dec 2026) |
| 24_ws_waitlist_expiry.sql | Workshops: a waiting list of 12 after the seats (unless "Close the form" is chosen); confirmation links end 2 days after they are sent | Yes (Dec 2026) |

When you add a script, add a row here and set it to "No" until the Director confirms he has run it.
