# Local storage and recovery

Open the database with `openQrStore()` from `src/storage.mjs`. Allocate an opaque UUIDv4 for each student. The organizer must keep that association and confirm the selected student before any operation. This module works on bytes. Image decoding, roster management and attendance are later stages.

| Operation | Result |
| --- | --- |
| `saveQr(db, id, null, bytes, passphrase)` | Creates the first active record and returns its version. |
| `readQr(db, id, passphrase)` | Returns `{version, payload}` or `null` if the slot is empty. |
| `saveQr(db, id, version, bytes, passphrase)` | Authenticates the current record, encrypts and verifies the replacement, then replaces the single active row. |
| `deleteQr(db, id, version, passphrase)` | Authenticates and removes the selected active record. |
| `backupQr(db, id, version, passphrase)` | Returns a portable, encrypted single-record Blob. |
| `restoreQr(db, id, file, passphrase)` | Authenticates a matching backup and creates a new first version in an empty slot. |

Pass the version returned by the last read or successful save. It contains a revision and a token from the fresh encryption salt. The token also detects a stale edit after deleting and recreating the same ID. A stale version raises `QrConflictError`. Reload the current record and let the operator review it. A retry using a new version must be an intentional new edit.

The device stores only an opaque key, revision and encrypted envelope. All asynchronous cryptography finishes before the final IndexedDB transaction. That transaction reads the version again, conditionally writes or deletes, and reports success on commit. An abort leaves the previous row intact. An interrupted caller can read the current version to learn whether the commit completed.

Backup files contain the opaque ID, versioned format, source revision, salt, IV and authenticated ciphertext. Restore requires the matching ID and passphrase and re-encrypts the bytes with fresh randomness. A backup cannot overwrite an active QR. Keep the ID-to-student mapping separately when assessing a device migration. The file provides no proof of issuer validity or freshness. Expiry must be checked before display.

Replacement or deletion removes the old active row from the application. The browser controls storage eviction and physical erasure. Independently exported files persist until their holder deletes them. No automatic retention period is configured. Institutional permission, a retention decision and physical iPhone offline acceptance are pending before real data use.

## Verification

Run `node --test` for the date and encryption suite. Run `python3 browser/run.py` for browser acceptance using a temporary Chrome profile. For WebKitGTK, use `python3 browser/run.py --webkitgtk --browser /path/to/MiniBrowser` in a graphical session. The runner serves only test modules on loopback and uses generated synthetic records. It exercises separate connections, competing writes, failed writes, backup recovery, deletion and a second browser process using the same profile.
