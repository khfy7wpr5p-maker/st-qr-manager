import {openQrStore, readQr, saveQr} from './storage.mjs';
import {maxImageSize, imageType, pack, unpack, dateRule} from './qr-image.mjs';
import {PlanError} from './roster.mjs';

const el = id => document.getElementById(id);
const dialog = el('qr-dialog');
let active = null;
const changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel('st-qr-manager-changes') : null;

function clearImage(id) {
  const image = el(id);
  const url = image.getAttribute('src');
  image.removeAttribute('src');
  image.hidden = true;
  if (url) URL.revokeObjectURL(url);
}

export function closeQr() {
  const previous = active;
  active = null;
  previous?.bytes?.fill(0);
  previous?.db?.close();
  if (dialog.open) dialog.close();
  clearImage('qr-preview');
  clearImage('qr-display');
  el('qr-form').reset();
  for (const id of ['qr-heading','qr-current','qr-message']) el(id).textContent = '';
}

export function notifyRosterChange() { changes?.postMessage({kind:'roster'}); }
if (changes) changes.onmessage = ({data}) => {
  if (active && (data?.kind === 'roster' || data?.id === active.id)) closeQr();
};
el('qr-close').onclick = closeQr;
dialog.addEventListener('cancel', event => { event.preventDefault(); closeQr(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && active?.viewer) closeQr(); });

async function renderImage(id, bytes, type) {
  clearImage(id);
  const image = el(id);
  const url = URL.createObjectURL(new Blob([bytes], {type}));
  image.src = url;
  try {
    await image.decode();
    if (image.getAttribute('src') !== url) return false;
    if (!image.naturalWidth || !image.naturalHeight) throw new Error();
    image.hidden = false;
    return true;
  } catch {
    if (image.getAttribute('src') === url) clearImage(id);
    throw new PlanError('Görsel açılamadı. Geçerli bir PNG veya JPEG seç.');
  }
}

// verifySelection rechecks the authenticated roster, date and session at use time.
export async function openStudentQr({id, name, password, viewer, verifySelection, report}) {
  closeQr();
  const state = {id, password, viewer, verifySelection, report, bytes:null, version:null, fileGeneration:0};
  active = state;
  try {
    await verifySelection();
    if (active !== state) return;
    const db = await openQrStore();
    if (active !== state) { db.close(); return; }
    state.db = db;
    const row = await readQr(db, id, password);
    try {
      if (active !== state) return;
      state.version = row?.version ?? null;
      let record;
      let detail = 'Bu öğrenci için henüz QR kaydı yok.';
      if (row) {
        try {
          record = unpack(row.payload);
          detail = 'Kayıtlı QR · ' + record.expiry;
        } catch {
          // Older opaque byte records have no verified expiry. Allow explicit replacement.
          detail = 'Kayıtlı QR biçimi veya bitiş tarihi okunamadı. Yeni görsel ve tarih seç.';
        }
      }
      if (viewer) {
        if (!record) throw new PlanError(detail + ' Haftalık programdan QR ekle veya yenile.');
        const rule = dateRule(record.expiry);
        if (!rule.allowed) throw new PlanError(rule.message);
        state.expiry = record.expiry;
        detail = record.expiry + ' · ' + (rule.message.startsWith('Bitiş') ? 'Bitiş tarihi' : rule.message);
        if (!await renderImage('qr-display', record.bytes, record.type)) return;
        await verifySelection();
        if (active !== state) return;
        if (!dateRule(record.expiry).allowed) throw new PlanError(dateRule(record.expiry).message);
      }
      el('qr-heading').textContent = name;
      el('qr-current').textContent = detail;
      el('qr-form').hidden = viewer;
      el('qr-save').disabled = true;
      el('qr-save').textContent = row ? 'Yeni QR ile değiştir' : 'QR’ı kaydet';
      dialog.classList.toggle('viewer', viewer);
      dialog.showModal();
    } finally { row?.payload.fill(0); }
  } catch (error) {
    if (active !== state) return;
    closeQr();
    throw error;
  }
}

function enableSave() {
  el('qr-save').disabled = !active?.bytes || !dateRule(el('qr-date').value).allowed ||
    !el('qr-confirm').checked || active.saving;
}
el('qr-file').onchange = async () => {
  const state = active;
  if (!state || state.viewer || state.saving) return;
  const serial = ++state.fileGeneration;
  const file = el('qr-file').files[0];
  state.bytes?.fill(0);
  state.bytes = null;
  clearImage('qr-preview');
  el('qr-confirm').checked = false;
  el('qr-message').textContent = '';
  enableSave();
  if (!file) return;
  let bytes;
  try {
    if (file.size > maxImageSize) throw new Error('Görsel çok büyük. Daha küçük bir PNG veya JPEG seç.');
    bytes = new Uint8Array(await file.arrayBuffer());
    if (active !== state || serial !== state.fileGeneration) return;
    const type = imageType(bytes);
    if (!await renderImage('qr-preview', bytes, type)) return;
    if (active !== state || serial !== state.fileGeneration) return;
    state.bytes = bytes;
    bytes = null;
  } catch (error) {
    if (active === state && serial === state.fileGeneration) el('qr-message').textContent = error.message;
  } finally {
    bytes?.fill(0);
    enableSave();
  }
};
el('qr-date').oninput = () => {
  el('qr-confirm').checked = false;
  const rule = dateRule(el('qr-date').value);
  el('qr-message').textContent = rule.allowed ? '' : rule.message;
  enableSave();
};
el('qr-confirm').onchange = enableSave;
el('qr-form').onsubmit = async event => {
  event.preventDefault();
  enableSave();
  const state = active;
  if (!state || state.viewer || el('qr-save').disabled) return;
  const expiry = el('qr-date').value;
  const payload = pack(state.bytes, expiry);
  state.saving = true;
  el('qr-form').inert = true;
  el('qr-message').textContent = 'QR kaydediliyor…';
  try {
    await state.verifySelection();
    if (active !== state) return;
    if (!dateRule(expiry).allowed) throw new PlanError(dateRule(expiry).message);
    await saveQr(state.db, state.id, state.version, payload, state.password);
    changes?.postMessage({kind:'qr', id:state.id});
    if (active !== state) return;
    closeQr();
    state.report('Öğrencinin QR kaydı güncellendi.');
  } catch (error) {
    if (active !== state) return;
    if (error.name === 'QrConflictError') {
      closeQr();
      state.report('Kayıt başka bir pencerede değişti. Güncel listeyi açıp tekrar seç.');
    } else {
      el('qr-message').textContent = error instanceof PlanError ? error.message : 'QR kaydedilemedi. Önceki kayıt korundu.';
    }
  } finally {
    payload.fill(0);
    state.saving = false;
    el('qr-form').inert = false;
    enableSave();
  }
};

export function checkQrDay() {
  if (active?.viewer && active.expiry && !dateRule(active.expiry).allowed) closeQr();
}
