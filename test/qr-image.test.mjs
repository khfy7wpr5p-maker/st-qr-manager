import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as qr from '../src/qr-image.mjs';
import {MAX_QR_BYTES} from '../src/vault.mjs';
const png = Uint8Array.of(137,80,78,71,13,10,26,10,1);
const jpg = Uint8Array.of(255,216,255,224,1);
test('image, format and normalized date round-trip together', () => {
  for (const [bytes, type] of [[png,'image/png'],[jpg,'image/jpeg']]) {
    const record = qr.unpack(qr.pack(bytes, '06/01/2027'));
    assert.equal(record.expiry, '2027-01-06');
    assert.equal(record.type, type);
    assert.deepEqual(record.bytes, bytes);
  }
});
test('unknown bytes, bad dates, oversized images and legacy payloads are rejected', () => {
  for (const [bytes, date] of [[png,'31/02/2027'],[new Uint8Array(),'2027-01-06'],
    [new TextEncoder().encode('<svg/>'),'2027-01-06'],[new Uint8Array(MAX_QR_BYTES),'2027-01-06']]) {
    assert.throws(() => qr.pack(bytes,date));
  }
  assert.throws(() => qr.unpack(jpg));
  const invalid = qr.pack(png, '2027-01-06'); invalid[0] = 0;
  assert.throws(() => qr.unpack(invalid));
});
test('show only dated credentials strictly before the expiry day in Istanbul', () => {
  const expiry = '2026-12-10';
  assert.equal(qr.dateRule(expiry,new Date('2026-12-09T20:59:59Z')).allowed,true);
  for (const date of ['2026-12-09T21:00:00Z','2026-12-10T21:00:00Z']) {
    assert.equal(qr.dateRule(expiry,new Date(date)).allowed,false);
  }
  assert.equal(qr.dateRule('',new Date()).allowed,false);
});
