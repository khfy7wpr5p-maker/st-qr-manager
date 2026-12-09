import {parseExpiry, expiryStatus} from './expiry.mjs';
import {MAX_QR_BYTES} from './vault.mjs';

// The version and calendar date are encrypted together with the original file.
const magic = 'STQI1';
const headerSize = magic.length + 10;
export const maxImageSize = MAX_QR_BYTES - headerSize;

export function imageType(bytes) {
  if ([137,80,78,71,13,10,26,10].every((b,i) => bytes[i] === b)) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  throw new Error('PNG veya JPEG biçiminde bir QR görseli seç.');
}

export function pack(bytes, date) {
  if (!(bytes instanceof Uint8Array) || bytes.length > maxImageSize) throw new Error('Görsel çok büyük.');
  imageType(bytes);
  const expiry = parseExpiry(date);
  if (!expiry) throw new Error('Bitiş tarihini kontrol et.');
  const payload = new Uint8Array(headerSize + bytes.length);
  payload.set(new TextEncoder().encode(magic + expiry));
  payload.set(bytes, headerSize);
  return payload;
}

export function unpack(payload) {
  const header = new TextDecoder().decode(payload.subarray(0, headerSize));
  const expiry = parseExpiry(header.slice(magic.length));
  if (!header.startsWith(magic) || !expiry || payload.length > MAX_QR_BYTES) throw new Error('QR kaydı okunamadı.');
  const bytes = payload.subarray(headerSize);
  return {expiry, bytes, type:imageType(bytes)};
}

export function dateRule(expiry, now = new Date()) {
  const {state, days} = expiryStatus(expiry, now);
  switch (state) {
    case 'valid': return {allowed:true, message:'Bitiş tarihi: ' + expiry};
    case 'renew': case 'urgent': return {allowed:true, message:'Yenilemeye ' + days + ' gün kaldı.'};
    case 'verify': return {allowed:false, message:'Bugün son gün. Geçerliliği doğrulayıp güncel QR ekle.'};
    case 'expired': return {allowed:false, message:'QR süresi dolmuş. Güncel bir QR ekle.'};
    default: return {allowed:false, message:'Bitiş tarihi doğrulanamadı.'};
  }
}
