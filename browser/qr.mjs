// Two generated QR fixtures encoding ST-TEST-A and ST-TEST-B.
const fixtures = ['iVBORw0KGgoAAAANSUhEUgAAAHQAAAB0AQAAAAB84SuKAAAAqElEQVR4nOWVsW0DQAwDT4Z7aoPsvx01AV0kRVyardUIAp44quBrwv+6B+/1BfPM7N3OzFZ6JbBWUvCfwIj1Mur8Axh/9P6ND2g/473NMfi3NfqbYZebKfRPCDD+SeWfBAFYUeKSf+Iq/gM4ht2sW/9xFEzhn4REiqSo0ieJsJOSD8JGpX8lEqTa/y9/hxev2/wE8LnO3wgvdPyw4AHV+YPt/q/58vvxAq0XY+bXGAM2AAAAAElFTkSuQmCC', 'iVBORw0KGgoAAAANSUhEUgAAAHQAAAB0AQAAAAB84SuKAAAAt0lEQVR4nOWVsQ3DMAwEj4F7/gbefyxv8JrgUyhF3MVsw0YQwMeTFI6q8B3rxT3+4F5VWktVpZG+E5A7GfgfQDWyqJ7VD2D8KP/mD7Se+d3uMXgfE/2qQmJVDfQHBCifGdVPQgO404lH83foXiP/XX8FRZ7pYQVcroz6jxt3d6ef91977GU4PdsfGzzE5P0//DXK9WP+LT78IQvLU/6u9GZwyN9pWfDc/wCCwAU95g9ptr/qz/+PN3/IS1wlSi3jAAAAAElFTkSuQmCC'];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, message) {
  for (let i=0; i<240; i++) { if (check()) return; await wait(50); }
  throw new Error(message);
}
const bytesOf = encoded => Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
const pass = 'synthetic roster browser password';

export async function testQr(frame) {
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  const el = id => doc.getElementById(id);
  const click = id => el(id).click();
  const ready = () => !el('workspace').inert;
  const dialog = el('qr-dialog');
  async function manage() {
    click('nav-plan');
    const group = el('group-list').querySelector('button');
    group.click();
    el('members').querySelector('button[aria-label$="QR ekle veya yenile"]').click();
    await until(() => dialog.open && ready(), 'QR editor did not open');
  }
  async function select(bytes, valid = true) {
    const transfer = new win.DataTransfer();
    transfer.items.add(new win.File([bytes], 'synthetic.png', {type:'image/png'}));
    el('qr-file').files = transfer.files;
    el('qr-file').dispatchEvent(new win.Event('change'));
    if (valid) await until(() => !el('qr-preview').hidden, 'Missing decoded preview');
    else await until(() => el('qr-message').textContent.length > 0, 'Invalid image not rejected');
  }
  function expiry(value) {
    el('qr-date').value = value;
    el('qr-date').dispatchEvent(new win.Event('input'));
  }
  async function display(which) {
    click('nav-today');
    el('daily-list').querySelector('button').click();
    el('daily-members').querySelector('button').click();
    click('show-qr');
    await until(() => dialog.open && !el('qr-display').hidden, 'Confirmed student QR not displayed');
    const actual = new Uint8Array(await (await fetch(el('qr-display').src)).arrayBuffer());
    const expected = bytesOf(fixtures[which]);
    if (!actual.every((b,i) => b === expected[i]) || actual.length !== expected.length) throw new Error('Wrong displayed QR');
    click('qr-close');
    if (el('qr-display').hasAttribute('src')) throw new Error('QR remained after close');
  }
  async function prepare(which) {
    await manage(); await select(bytesOf(fixtures[which]));
    expiry('2099-12-31'); click('qr-confirm');
    if (el('qr-save').disabled) throw new Error('Valid human-confirmed QR was blocked');
  }
  await manage();
  await select(Uint8Array.of(0,1), false);
  if (!el('qr-save').disabled) throw new Error('Invalid image accepted');
  await select(bytesOf(fixtures[0]));
  expiry('2000-01-01'); click('qr-confirm');
  if (!el('qr-save').disabled) throw new Error('Expired date allowed');
  expiry('2099-12-31');
  if (!el('qr-save').disabled || el('qr-confirm').checked) throw new Error('Date edit reused old confirmation');
  click('qr-confirm'); click('qr-save');
  await until(() => !dialog.open, 'First QR save failed');
  await display(0);
  click('nav-plan');
  el('group-list').querySelector('button').click();
  el('student-name').value = 'İkinci test öğrencisi';
  el('new-student').requestSubmit();
  await until(() => ready() && el('members').textContent.includes('İkinci test öğrencisi'), 'Second student missing');
  click('nav-today');
  el('daily-list').querySelector('button').click();
  [...el('daily-members').querySelectorAll('button')].find(b => b.textContent.includes('İkinci test öğrencisi')).click();
  click('confirm-pick');
  await until(() => ready() && !el('show-qr').hidden, 'Second arrival was not confirmed');
  click('show-qr');
  await until(() => ready() && el('status').textContent.includes('henüz QR kaydı yok'), 'Another student QR was exposed');
  if (dialog.open || el('qr-display').hasAttribute('src')) throw new Error('Wrong student image remained visible');
  await prepare(1);
  const proto = win.IDBObjectStore.prototype;
  const put = proto.put;
  proto.put = function (...args) {
    const req = put.apply(this,args);
    req.addEventListener('success', () => this.transaction.abort());
    return req;
  };
  try {
    click('qr-save');
    await until(() => el('qr-message').textContent.includes('kaydedilemedi'), 'Write failure unreported');
  } finally { proto.put = put; }
  click('qr-close'); await display(0);
  await prepare(1); click('qr-save'); await until(() => !dialog.open, 'Replacement failed');
  await display(1);
  await fetch('/step',{method:'POST',body:'PASS confirmed import, expired date block, atomic rollback and exact replacement image'});
  const {openQrStore,readQr,saveQr} = await import('../src/storage.mjs');
  const {pack} = await import('../src/qr-image.mjs');
  const db = await openQrStore();
  try {
    // Other acceptance cases use different databases. Only this student's QR is in the app vault.
    const key = await new Promise((resolve,reject) => {
      const req = db.transaction('active').objectStore('active').getAllKeys();
      req.onsuccess = () => req.result.length === 1 ? resolve(req.result[0]) : reject(new Error('Unexpected QR count'));
      req.onerror = () => reject(req.error);
    });
    const row = await readQr(db,key,pass);
    const expired = await saveQr(db,key,row.version,pack(bytesOf(fixtures[1]),'2000-01-01'),pass);
    click('show-qr');
    await until(() => ready() && el('status').textContent.includes('süresi dolmuş'), 'Expired saved QR was displayed');
    if (dialog.open || !el('qr-display').hidden) throw new Error('Expired image visible');
    await saveQr(db,key,expired,bytesOf(fixtures[1]),pass);
    await prepare(1); click('qr-save'); await until(() => !dialog.open,'Legacy replacement failed');
    await display(1);
    await fetch('/step',{method:'POST',body:'PASS student isolation, expired stored record blocked and authenticated legacy record renewed'});
  } finally { db.close(); }
  await until(() => el('offline-state').textContent.includes('hazır'), 'Offline shell was not prepared');
  const cacheNames = await caches.keys();
  const cacheName = cacheNames.find(n => n.startsWith('st-qr-shell:'));
  const cache = await caches.open(cacheName);
  const paths = (await cache.keys()).map(r => new URL(r.url).pathname);
  if (paths.length !== 12 || paths.some(p => !p.startsWith('/src/') && !['/index.html','/organizer.css'].includes(p))) {
    throw new Error('Unexpected cached data');
  }
  await fetch('/test-offline', {method:'POST'});
  const cold = document.createElement('iframe');
  try {
    cold.src = '/src/defter.html';
    const loaded = new Promise(resolve => cold.onload = resolve);
    document.body.append(cold); await loaded;
    const get = id => cold.contentDocument.getElementById(id);
    if (!get('workspace')?.hidden) throw new Error('Offline entry must start locked');
    get('pass').value = pass; get('access').requestSubmit();
    await until(() => !get('workspace').hidden && !get('workspace').inert, 'Offline unlock failed');
    get('daily-list').querySelector('button').click();
    get('daily-members').querySelector('button').click();
    if (!get('show-qr').hidden) throw new Error('Unconfirmed QR visible');
    get('confirm-pick').click();
    await until(() => !get('show-qr').hidden && !get('workspace').inert,'Offline confirmation failed');
    get('show-qr').click();
    await until(() => get('qr-dialog').open && !get('qr-display').hidden,'Offline display failed');
    await fetch('/step',{method:'POST',body:'PASS offline shell reload, unlock, manual arrival and QR display with application origin unavailable'});
  } finally {
    cold.remove();
    await fetch('/test-online', {method:'POST'});
  }
}
