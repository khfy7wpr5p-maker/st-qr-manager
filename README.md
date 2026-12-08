# st-qr-manager — local QR organizer

Independent prototype, not a GSB integration. No real student data, images, QR decoding, network or attendance automation. The prototype provides calendar reminders and encrypted local storage with one active QR per opaque student ID. See [local storage, backup and recovery](docs/qr02b.md).

## Run tests

Node.js 22: `node --test`. Browser acceptance: run `python3 browser/run.py` with Google Chrome installed. Both suites use only standard libraries.

## Date rules

Strict `DD/MM/YYYY` or `YYYY-MM-DD`, calendar-valid only. Europe/Istanbul day boundary. More than 7 days: valid (calendar only), 2–7: renew, 1: urgent, 0: verify with issuer (inclusive/exclusive cutoff not confirmed), negative: expired, invalid: unknown. Never treat a date as credential authentication.

See `docs/plan.md`. Production use is blocked until institutional authorization, storage security and device acceptance are confirmed.
