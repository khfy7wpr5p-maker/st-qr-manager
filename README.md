# ST QR Manager

The home page is a passwordless, on-device QR list. Tap **QR ekle**, enter a student name, select a local PNG/JPEG/WebP and save. Tap the name to display the QR or **Yenile** to replace it. The expiry date is optional. New images and names are encrypted with a browser-generated, non-exportable key and saved locally in IndexedDB. Anyone who can open this browser profile can view the list. The previous encrypted organizer and its existing records remain available at `src/defter.html`.

## Previous class organizer

This local organizer lets an instructor set up weekly classes, enroll students, open today's class and confirm a selected student's presence manually. It uses the Europe/Istanbul calendar. The program and roster are encrypted on the device. A confirmation lasts only for the current unlocked session and lesson date. The official attendance app handles attendance submission.

## Try the organizer locally

Run `python3 -m http.server 8000 --bind 127.0.0.1` from the repository root. For the previous class organizer open `http://127.0.0.1:8000/src/defter.html`. Select **İlk kez kullanıyorum · Program oluştur** and choose a passphrase of at least 16 characters. Under **Haftalık program**, create a group, add a weekly time and add synthetic students. Under **Bugün**, open a scheduled lesson, select an enrolled student and confirm their arrival. Use **Kilitle** when finished.

The roster occupies a separate encrypted database on this browser origin. The passphrase stays in the unlocked session. Use the same browser, origin and passphrase to reopen the roster. Clearing site data removes the local program. QR backups cover individual QRs; roster backup, PWA installation and physical iPhone offline acceptance are separate work. See [QR storage and recovery](docs/qr02b.md).

## Add or renew a QR

1. From **Haftalık program**, open the group and choose **QR ekle / yenile** next to the student. Select a local PNG or JPEG (for example, a screenshot saved from WhatsApp).
2. Check the preview against the selected student, enter the printed expiry date and confirm both before saving. A successful renewal replaces the active encrypted image and date together. A failed write retains the previous record. The app preserves the original image bytes.
3. From **Bugün**, select the lesson and student, manually confirm arrival and tap **QR’ı göster**. The image fills the browser viewport. Tap **Kapat** to return. An unreadable date, expiry day or past date blocks display. The QR contents and issuer validity are not verified by the app.

After **Çevrimdışı kullanıma hazır** appears on HTTPS or localhost, the application shell is available for offline reopening on that origin. The service worker caches only application code and styles. QR files, passwords and roster records stay outside its cache. Bump the version in `sw.js` when changing the cached shell.

### Physical iPhone acceptance (pending)

Using synthetic records on an approved HTTPS test origin, import a saved image through the iOS file/photo picker. Wait for offline readiness, enable airplane mode, close Safari and reopen the same URL. Unlock, confirm arrival and display the QR. Scan the synthetic code with a second device and compare the decoded test value. Renew it with a different synthetic QR, repeat the scan and verify the first image is no longer shown. Record the device and iOS version with the result.

## Run tests

Node.js 22: `node --test`. Browser acceptance: run `python3 browser/run.py` with Google Chrome installed. Both suites use only standard libraries.

## Date rules

Strict `DD/MM/YYYY` or `YYYY-MM-DD`, calendar-valid only. Europe/Istanbul day boundary. More than 7 days: valid (calendar only), 2–7: renew, 1: urgent, 0: verify with issuer (inclusive/exclusive cutoff not confirmed), negative: expired, invalid: unknown. Never treat a date as credential authentication.

See `docs/plan.md`. Production use is blocked until institutional authorization, storage security and device acceptance are confirmed.
