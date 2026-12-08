import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as vault from '../src/vault.mjs';
const id = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const password = 'synthetic test password only';
const payload = new TextEncoder().encode('synthetic fixture');
test('encrypt and decrypt bytes with matching identity and revision', async () => {
  const record = await vault.seal(id, 1, payload, password);
  assert.equal(record.version, 1);
  assert.equal(record.salt.length, 16);
  assert.equal(record.iv.length, 12);
  assert.notDeepEqual(record.ciphertext, payload);
  assert.deepEqual(await vault.open(record, id, 1, password), payload);
});
test('fresh salt and IV for each encryption', async () => {
  const a = await vault.seal(id, 1, payload, password);
  const b = await vault.seal(id, 1, payload, password);
  assert.notDeepEqual(a.salt, b.salt);
  assert.notDeepEqual(a.iv, b.iv);
  assert.notDeepEqual(a.ciphertext, b.ciphertext);
});
test('wrong password is rejected', async () => {
  const record = await vault.seal(id, 1, payload, password);
  await assert.rejects(vault.open(record, id, 1, 'different test password'));
});
test('wrong identity and revision are rejected', async () => {
  const record = await vault.seal(id, 1, payload, password);
  await assert.rejects(vault.open(record, other, 1, password));
  await assert.rejects(vault.open(record, id, 2, password));
  await assert.rejects(vault.open({...record, id: other}, other, 1, password));
  await assert.rejects(vault.open({...record, revision: 2}, id, 2, password));
});
test('tampered ciphertext is rejected', async () => {
  const record = await vault.seal(id, 1, payload, password);
  const tampered = record.ciphertext.slice(); tampered[0] ^= 1;
  await assert.rejects(vault.open({...record, ciphertext: tampered}, id, 1, password));
});
test('malformed envelopes fail closed', async () => {
  const record = await vault.seal(id, 1, payload, password);
  for (const patch of [{version:2},{iv:new Uint8Array(8)},{salt:new Uint8Array(8)},{ciphertext:new Uint8Array(15)}]) {
    await assert.rejects(vault.open({...record,...patch}, id, 1, password));
  }
});
test('weak password, invalid id, revision and payload are rejected', async () => {
  await assert.rejects(vault.seal(id, 1, payload, '1234'));
  await assert.rejects(vault.seal('name', 1, payload, password));
  await assert.rejects(vault.seal(id, 0, payload, password));
  await assert.rejects(vault.seal(id, 1, new Uint8Array(), password));
  await assert.rejects(vault.seal(id, 1, new Uint8Array(8*1024*1024+1), password));
});
