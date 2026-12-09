# ST QR Manager — staged implementation

## Scope and design
Two-device workflow: a local organizer on one phone and the official attendance app on another. No automatic attendance submission, GSB API integration, credential decoding, or change to other ST projects. PWA on an isolated origin is the proposed option; native iOS is an alternative if local storage and share integration require it. No hosting or deployment in this stage.

## Stages
1. QR-01: pure date validation and reminder states; synthetic data only. Test invalid dates, leap year, day 7/1/0, expiration, Istanbul midnight.
2. QR-02: threat model and institutional authorization gate; secure local storage, atomic replacement by internal student ID, delete obsolete record only after successful validated replacement, rollback on failure, retention and deletion, encrypted backups with documented limitations. Do not import real credentials before authorization. Never put student data in source, CI, issue trackers or cloud analytics. Verify storage and backup tests with synthetic data.
3. QR-03: roster, course grouping, weekly schedule, manual presence confirmation; avoid false attendance, no automatic submission. Verify official workflow with authorized synthetic or official test credentials only.
4. QR-04: local image selection and optional OCR with human confirmation of date and student mapping; no third-party upload; prevent wrong-person replacement. iPhone Safari/PWA acceptance, offline tests, privacy review.
5. Release only after explicit approval and institution's policy, security and device acceptance gates. GitHub Pages publishes code only; evaluate distinct origin to avoid same-origin data exposure to unrelated projects. No deployment authorized now.

## Current known limitations
Date rules, encrypted IndexedDB storage and single-record encrypted backup are implemented. The QR-03 interface supports an encrypted weekly roster, daily lesson selection and session-only manual arrival confirmation. QR-04 adds local PNG/JPEG import with human confirmation, atomic image/date replacement, daily QR display and an offline application shell. OCR is optional and deferred. Physical iPhone picker, offline restart and second-device scan acceptance are pending. See [storage and recovery](qr02b.md). The date shown by an issuer is not proof of validity. Day 0 is intentionally 'verify' until issuer cutoff semantics are confirmed. The device clock is not a trusted issuer clock.
