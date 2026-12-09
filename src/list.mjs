import {openList,entries,readImage,saveImage} from './list-store.mjs';
import {expiryStatus} from './expiry.mjs';
const el = id => document.getElementById(id);
let db, editing, chosen, selection = 0, display = 0, saving = false;
const changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel('st-qr-list') : null;
const dayOK = expiry => !expiry || ['valid','renew','urgent'].includes(expiryStatus(expiry).state);
let visible;
function release(img) {
  if (img.hasAttribute('src')) URL.revokeObjectURL(img.getAttribute('src'));
  img.removeAttribute('src');
}
function hideQr() {
  display++; visible = null; el('viewer').close(); release(el('picture')); el('title').textContent = '';
}
async function show(id) {
  const ticket = ++display;
  try {
    const row = await readImage(db,id);
    if (ticket !== display) return;
    if (!row) throw new Error('QR kaydı bulunamadı.');
    if (!dayOK(row.meta.expiry)) throw new Error('QR’ın bitiş tarihi geldi. Yenile ile güncel görseli seç.');
    visible = row.meta;
    release(el('picture'));
    el('picture').src = URL.createObjectURL(row.image);
    el('title').textContent = row.meta.name;
    el('message').textContent = '';
    el('viewer').showModal();
  } catch (e) { el('message').textContent = e.message; }
}
function edit(row) {
  selection++; chosen = null; editing = row;
  el('form').reset(); release(el('preview')); el('preview').hidden = true;
  el('edit-title').textContent = row ? 'QR yenile' : 'QR ekle';
  el('name').value = row?.name ?? ''; el('save').disabled = true;
  el('error').textContent = ''; el('editor').showModal();
}
function closeEditor() {
  selection++; chosen = null; editing = null;
  release(el('preview')); el('form').reset(); el('editor').close();
}
function btn(text, style, handler) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = text; b.className = style; b.onclick = handler; return b;
}
async function refresh() {
  const rows = await entries(db);
  el('list').replaceChildren(...rows.map(row => {
    const li = document.createElement('div'); li.className = 'row';
    const renew = btn('Yenile','quiet',() => edit(row));
    renew.setAttribute('aria-label',row.name + ' için QR yenile');
    li.append(btn(row.name,'row-button',() => show(row.id)),renew);
    return li;
  }));
  if (!rows.length) el('list').textContent = 'İlk QR’ı eklemek için “QR ekle”ye dokun.';
}
el('file').onchange = async () => {
  const ticket = ++selection;
  const file = el('file').files[0];
  chosen = null; release(el('preview')); el('preview').hidden = true;
  el('error').textContent = ''; el('save').disabled = true;
  if (!file) return;
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error('8 MB’tan küçük bir görsel seç.');
    const b = new Uint8Array(await file.slice(0,12).arrayBuffer());
    const png = [137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n);
    const jpg = b[0]===255 && b[1]===216 && b[2]===255;
    const tag = new TextDecoder().decode(b);
    const webp = tag.startsWith('RIFF') && tag.slice(8)==='WEBP';
    if (!png && !jpg && !webp) throw new Error('PNG, JPEG veya WebP görseli seç.');
    if (ticket !== selection) return;
    const blob = file.slice(0,file.size,png ? 'image/png' : jpg ? 'image/jpeg' : 'image/webp');
    el('preview').src = URL.createObjectURL(blob);
    await el('preview').decode();
    if (ticket !== selection) return;
    chosen = blob; el('preview').hidden = false; el('save').disabled = false;
  } catch (e) {
    if (ticket === selection) { release(el('preview')); el('error').textContent = e.message || 'Görsel açılamadı.'; }
  }
};
el('form').onsubmit = async event => {
  event.preventDefault();
  const name = el('name').value.trim(), expiry = el('expiry').value;
  if (!chosen || saving) return;
  if (!name) { el('error').textContent = 'Öğrenci adını gir.'; el('name').focus(); return; }
  if (!dayOK(expiry)) { el('error').textContent = 'İleri bir bitiş tarihi gir veya tarihi boş bırak.'; return; }
  saving = true; el('form').inert = true;
  try {
    await saveImage(db,editing,name,expiry,chosen);
    changes?.postMessage('changed'); closeEditor(); await refresh();
    el('message').textContent = 'QR kaydedildi.';
  } catch (e) { el('error').textContent = e.message || 'Kaydedilemedi.'; }
  finally { saving = false; el('form').inert = false; }
};
el('editor').oncancel = e => { e.preventDefault(); if (!saving) closeEditor(); };
el('viewer').oncancel = e => { e.preventDefault(); hideQr(); };
el('add').onclick = () => edit(null);
el('cancel').onclick = closeEditor;
el('close').onclick = hideQr;
document.addEventListener('visibilitychange', () => { if (document.hidden) hideQr(); });
window.addEventListener('pagehide', hideQr);
if (changes) changes.onmessage = () => { hideQr(); if (db) refresh().catch(() => { el('message').textContent = 'Listeyi yeniden aç.'; }); };
setInterval(() => { if (visible && !dayOK(visible.expiry)) hideQr(); }, 15000);
try {
  db = await openList(); await refresh(); el('add').disabled = false;
} catch { el('message').textContent = 'Telefonun yerel depolaması açılamadı.'; }
if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL('../sw.js',import.meta.url)).catch(() => {
  el('message').textContent = 'Çevrimdışı açılış için bağlantı varken sayfayı tekrar aç.';
});
