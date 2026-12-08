import * as storage from '../src/storage.mjs';

const id = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const password = 'synthetic fixture password';
const wrong = 'different synthetic password';
const first = Uint8Array.of(10, 20, 30);
const second = Uint8Array.of(40, 50, 60);

function assert(value, message) {
  if (!value) throw new Error(message);
}

function bytesEqual(left, right) {
  return left.length === right.length && left.every((value, i) => value === right[i]);
}

async function rejects(operation, name) {
  try {
    await operation;
  } catch (error) {
    if (name) assert(error.name === name, 'Unexpected error: ' + error.name);
    return;
  }
  throw new Error('Expected rejection');
}

function step(name) {
  return fetch('/step', {method: 'POST', body: name});
}

function raw(db, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('active', mode);
    const request = action(tx.objectStore('active'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

export async function run() {
  assert(typeof storage.openQrStore === 'function', 'Missing IndexedDB storage API');
  const dbName = 'synthetic-' + crypto.randomUUID();
  let db = await storage.openQrStore(dbName);
  const another = await storage.openQrStore(dbName);
  try {
    const save = (expected, bytes, pass = password) => storage.saveQr(db, id, expected, bytes, pass);
    const current = () => storage.readQr(db, id, password);
    const count = () => raw(db, 'readonly', store => store.count());
    assert(await current() === null, 'Expected empty storage');
    const original = await save(null, first);
    assert(original.revision === 1, 'Creation must start at revision 1');
    db.close();
    db = await storage.openQrStore(dbName);
    assert(bytesEqual((await current()).payload, first), 'Missing persisted payload');
    const row = await raw(db, 'readonly', store => store.get(id));
    assert(Object.keys(row).sort().join() === 'envelope,revision', 'Unexpected stored fields');
    assert(Object.keys(row.envelope).sort().join() === 'ciphertext,id,iv,revision,salt,version', 'Unexpected envelope fields');
    await step('PASS encrypted record survives connection close/reopen');

    await rejects(save(null, second), 'QrConflictError');
    await rejects(save(original, second, wrong));
    await rejects(save(original, new Uint8Array()));
    await rejects(storage.deleteQr(db, id, original, wrong));
    assert(bytesEqual((await current()).payload, first), 'Rejected change damaged active record');
    await step('PASS duplicate create, bad password and invalid payload preserve the active QR');

    const backup = await storage.backupQr(db, id, original, password);
    assert(backup instanceof Blob, 'Expected a portable backup file');
    await rejects(storage.backupQr(db, id, original, wrong));
    const nativePut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = nativePut.apply(this, args);
      request.addEventListener('success', () => this.transaction.abort());
      return request;
    };
    try {
      await rejects(save(original, second), 'AbortError');
    } finally {
      IDBObjectStore.prototype.put = nativePut;
    }
    assert(bytesEqual((await current()).payload, first), 'Transaction abort lost the old QR');
    await step('PASS abort after a successful IndexedDB put rolls back replacement');

    IDBObjectStore.prototype.put = () => { throw new DOMException('Test quota', 'QuotaExceededError'); };
    try {
      await rejects(save(original, second), 'QuotaExceededError');
    } finally {
      IDBObjectStore.prototype.put = nativePut;
    }
    assert(bytesEqual((await current()).payload, first), 'Quota error lost the old QR');
    await step('PASS injected write quota error preserves the active QR');

    const third = Uint8Array.of(70, 80, 90);
    const results = await Promise.allSettled([
      save(original, second), storage.saveQr(another, id, original, third, password)
    ]);
    const winner = results.findIndex(result => result.status === 'fulfilled');
    assert(winner >= 0 && results[1 - winner].reason?.name === 'QrConflictError', 'Two writers must have exactly one winner');
    const latest = await current();
    assert(latest.version.revision === 2 && bytesEqual(latest.payload, [second, third][winner]), 'Wrong winner');
    assert(await count() === 1, 'Duplicate records after replacement');
    await rejects(storage.restoreQr(db, id, backup, password), 'QrConflictError');
    await rejects(storage.deleteQr(db, id, original, password), 'QrConflictError');
    assert(bytesEqual((await current()).payload, latest.payload), 'Stale backup or delete overwrote latest revision');
    await step('PASS competing connections, stale delete and backup overwrite');

    await storage.saveQr(db, other, null, first, password);
    await storage.deleteQr(db, id, latest.version, password);
    assert(await current() === null && await count() === 1, 'Delete must remove exactly one record');
    await rejects(storage.restoreQr(db, id, backup, wrong));
    await rejects(storage.restoreQr(db, crypto.randomUUID(), backup, password));
    const tampered = new Uint8Array(await backup.arrayBuffer());
    tampered[tampered.length - 1] ^= 1;
    await rejects(storage.restoreQr(db, id, new Blob([tampered]), password));
    assert(await current() === null && await count() === 1, 'Invalid backup created data');
    const restored = await storage.restoreQr(db, id, backup, password);
    assert(bytesEqual((await current()).payload, first), 'Backup round trip lost bytes');
    await rejects(save(original, third), 'QrConflictError');
    assert(restored.revision === 1 && await count() === 2, 'Wrong restored revision or row count');
    await step('PASS explicit deletion, authenticated backup restore and pre-deletion stale writer');

    const damaged = await raw(db, 'readonly', store => store.get(id));
    damaged.envelope.ciphertext[0] ^= 1;
    await raw(db, 'readwrite', store => store.put(damaged, id));
    await rejects(save(restored, second));
    await rejects(storage.backupQr(db, id, restored, password));
    const after = await raw(db, 'readonly', store => store.get(id));
    assert(bytesEqual(after.envelope.ciphertext, damaged.envelope.ciphertext), 'Corrupt record got overwritten');
    await step('PASS damaged current record blocks renewal and backup');

    const persistent = await storage.openQrStore('restart-check');
    try {
      await storage.saveQr(persistent, id, null, second, password);
    } finally {
      persistent.close();
    }
  } finally {
    db.close();
    another.close();
    indexedDB.deleteDatabase(dbName);
  }
}

export async function checkReopen() {
  const db = await storage.openQrStore('restart-check');
  try {
    const row = await storage.readQr(db, id, password);
    assert(row?.version.revision === 1 && bytesEqual(row.payload, second), 'Active QR lost across browser restart');
    await step('PASS persisted ciphertext decrypts after a full browser restart');
  } finally {
    db.close();
  }
}
