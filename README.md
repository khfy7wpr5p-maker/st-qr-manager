# st-qr-manager — local QR organizer

This local organizer lets an instructor set up weekly classes, enroll students, open today's class and confirm a selected student's presence manually. It uses the Europe/Istanbul calendar. The program and roster are encrypted on the device. A confirmation lasts only for the current unlocked session and lesson date. The official attendance app handles attendance submission.

## Try the organizer locally

Run `python3 -m http.server 8000 --bind 127.0.0.1` from the repository root and open `http://127.0.0.1:8000/`. Select **İlk kez kullanıyorum · Program oluştur** and choose a passphrase of at least 16 characters. Under **Haftalık program**, create a group, add a weekly time and add synthetic students. Under **Bugün**, open a scheduled lesson, select an enrolled student and confirm their arrival. Use **Kilitle** when finished.

The roster occupies a separate encrypted database on this browser origin. The passphrase stays in the unlocked session. Use the same browser, origin and passphrase to reopen the roster. Clearing site data removes the local program. QR backups cover individual QRs; roster backup, QR image import/display, PWA installation and physical iPhone offline acceptance are separate work. See [QR storage and recovery](docs/qr02b.md).

## Run tests

Node.js 22: `node --test`. Browser acceptance: run `python3 browser/run.py` with Google Chrome installed. Both suites use only standard libraries.

## Date rules

Strict `DD/MM/YYYY` or `YYYY-MM-DD`, calendar-valid only. Europe/Istanbul day boundary. More than 7 days: valid (calendar only), 2–7: renew, 1: urgent, 0: verify with issuer (inclusive/exclusive cutoff not confirmed), negative: expired, invalid: unknown. Never treat a date as credential authentication.

See `docs/plan.md`. Production use is blocked until institutional authorization, storage security and device acceptance are confirmed.
