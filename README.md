# st-qr-manager — QR-01 local foundation

Independent prototype, not a GSB integration. No real student data, images, QR decoding, network or attendance automation. The only code in this slice is a calendar-date validator and renewal reminder.

## Run tests

Node.js 22: `node --test`. No third-party dependencies.

## Date rules

Strict `DD/MM/YYYY` or `YYYY-MM-DD`, calendar-valid only. Europe/Istanbul day boundary. More than 7 days: valid (calendar only), 2–7: renew, 1: urgent, 0: verify with issuer (inclusive/exclusive cutoff not confirmed), negative: expired, invalid: unknown. Never treat a date as credential authentication.

See `docs/plan.md`. Production use is blocked until institutional authorization, storage security and device acceptance are confirmed.
