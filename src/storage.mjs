import {assertRecordId, MAX_QR_BYTES, open, seal} from './vault.mjs';

const STORE = 'active';

export function openQrStore(name = 'st-qr-manager') {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Close other connections before upgrading QR storage'));
    };
    request.onupgradeneeded = () => {
      if (blocked) request.transaction.abort();
      else request.result.createObjectStore(STORE);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) return db.close();
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

function readRow(db, id) {
  assertRecordId(id);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE);
    const request = tx.objectStore(STORE).get(id);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error ?? new DOMException('Read aborted', 'AbortError'));
  });
}

// A fresh salt distinguishes a restored or recreated revision from its predecessor.
function versionOf(row) {
  if (row === undefined) return null;
  const token = Array.from(row.envelope.salt, b => b.toString(16).padStart(2, '0')).join('');
  return {revision: row.revision, token};
}

function expectedVersion(value) {
  if (value === null) return null;
  if (!Number.isSafeInteger(value?.revision) || value.revision < 1 ||
      typeof value.token !== 'string' || !/^[a-f0-9]{32}$/.test(value.token)) {
    throw new TypeError('Invalid expected QR version');
  }
  return {revision: value.revision, token: value.token};
}

function checkVersion(row, expected) {
  const version = versionOf(row);
  if (version?.revision !== expected?.revision || version?.token !== expected?.token) {
    throw new DOMException('The active QR changed. Reload its current version.', 'QrConflictError');
  }
}

async function verifiedRow(db, id, expected, password) {
  const row = await readRow(db, id);
  checkVersion(row, expected);
  if (row !== undefined) {
    const bytes = await open(row.envelope, id, row.revision, password);
    bytes.fill(0);
  }
  return row;
}

// All asynchronous cryptography finishes before starting this transaction.
function commit(db, id, expected, replacement) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const read = store.get(id);
    let failure;
    read.onsuccess = () => {
      try {
        checkVersion(read.result, expected);
        if (replacement === null) store.delete(id);
        else store.put(replacement, id);
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(failure ?? tx.error ?? new DOMException('Write aborted', 'AbortError'));
  });
}

export async function readQr(db, id, password) {
  const row = await readRow(db, id);
  if (row === undefined) return null;
  const payload = await open(row.envelope, id, row.revision, password);
  return {version: versionOf(row), payload};
}

export async function saveQr(db, id, version, payload, password) {
  const expected = expectedVersion(version);
  if (!(payload instanceof Uint8Array) || !payload.length || payload.length > MAX_QR_BYTES) {
    throw new TypeError('Invalid QR payload');
  }
  const bytes = new Uint8Array(payload);
  try {
    await verifiedRow(db, id, expected, password);
    const revision = (expected?.revision ?? 0) + 1;
    const envelope = await seal(id, revision, bytes, password);
    const verified = await open(envelope, id, revision, password);
    try {
      if (verified.length !== bytes.length || !bytes.every((value, i) => value === verified[i])) {
        throw new Error('Replacement failed verification');
      }
    } finally {
      verified.fill(0);
    }
    const row = {revision, envelope};
    await commit(db, id, expected, row);
    return versionOf(row);
  } finally {
    bytes.fill(0);
  }
}

export async function deleteQr(db, id, version, password) {
  const expected = expectedVersion(version);
  if (!expected) throw new TypeError('Select an active QR before deletion');
  await verifiedRow(db, id, expected, password);
  await commit(db, id, expected, null);
}

// V1 file: ASCII magic + UUIDv4 + uint64 revision (big endian) + salt + IV + ciphertext/tag.
const MAGIC = 'STQRB1';
const REVISION_OFFSET = MAGIC.length + 36;
const SALT_OFFSET = REVISION_OFFSET + 8;
const IV_OFFSET = SALT_OFFSET + 16;
const BODY_OFFSET = IV_OFFSET + 12;

export async function backupQr(db, id, version, password) {
  const expected = expectedVersion(version);
  if (!expected) throw new TypeError('Select an active QR before backup');
  const {envelope, revision} = await verifiedRow(db, id, expected, password);
  const header = new TextEncoder().encode(MAGIC + id);
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(revision));
  return new Blob([header, counter, envelope.salt, envelope.iv, envelope.ciphertext],
    {type: 'application/octet-stream'});
}

export async function restoreQr(db, id, file, password) {
  assertRecordId(id);
  if (!(file instanceof Blob) || file.size < BODY_OFFSET + 17 ||
      file.size > BODY_OFFSET + MAX_QR_BYTES + 16) throw new Error('Invalid QR backup size');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const header = new TextDecoder().decode(bytes.subarray(0, REVISION_OFFSET));
  if (header !== MAGIC + id) throw new Error('Backup does not match the selected record');
  const revision = Number(new DataView(bytes.buffer).getBigUint64(REVISION_OFFSET));
  const record = {
    version: 1, id, revision, salt: bytes.subarray(SALT_OFFSET, IV_OFFSET),
    iv: bytes.subarray(IV_OFFSET, BODY_OFFSET), ciphertext: bytes.subarray(BODY_OFFSET)
  };
  const payload = await open(record, id, revision, password);
  try {
    // Only create in an empty slot. Re-sealing also invalidates pre-deletion writers.
    return await saveQr(db, id, null, payload, password);
  } finally {
    payload.fill(0);
  }
}
