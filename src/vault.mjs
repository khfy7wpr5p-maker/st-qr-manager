// QR-02A: authenticated encryption primitives only; no persistence or real credentials.
export const MAX_QR_BYTES = 8 * 1024 * 1024;
const encoder = new TextEncoder();
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const random = size => crypto.getRandomValues(new Uint8Array(size));
const bytes = (value, min, max = min) => value instanceof Uint8Array && value.length >= min && value.length <= max;
export function assertRecordId(id) {
  if (typeof id !== 'string' || !idPattern.test(id)) throw new Error('Invalid record identity');
}
function check(id, revision, password) {
  assertRecordId(id);
  if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('Invalid record identity');
  if (typeof password !== 'string' || password.length < 16 || password.length > 1024) throw new Error('Invalid passphrase length');
}
const aad = (id, revision) => encoder.encode(JSON.stringify(['st-qr-manager', 1, id, revision]));
async function key(password, salt) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2', hash:'SHA-256', salt, iterations:600000}, material, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
}
export async function seal(id, revision, payload, password) {
  check(id, revision, password);
  if (!bytes(payload, 1, MAX_QR_BYTES)) throw new Error('Invalid payload');
  const copy = payload.slice();
  const salt = random(16), iv = random(12);
  try {
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:aad(id, revision), tagLength:128}, await key(password, salt), copy));
    return {version:1, id, revision, salt, iv, ciphertext};
  } finally { copy.fill(0); }
}
export async function open(record, id, revision, password) {
  check(id, revision, password);
  if (!record || record.version !== 1 || record.id !== id || record.revision !== revision || !bytes(record.salt,16) || !bytes(record.iv,12) || !bytes(record.ciphertext,17,MAX_QR_BYTES+16)) throw new Error('Invalid encrypted record');
  const salt = record.salt.slice(), iv = record.iv.slice(), ciphertext = record.ciphertext.slice();
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM', iv, additionalData:aad(id, revision), tagLength:128}, await key(password, salt), ciphertext));
}
