// The browser persists a non-exportable key. Opening this browser profile grants access.
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function get(db, store, id) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getKey(db) {
  const existing = await get(db, 'keys', 'local');
  if (existing) return existing;
  const candidate = await crypto.subtle.generateKey({name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('keys', 'readwrite');
    const store = tx.objectStore('keys');
    const read = store.get('local');
    read.onsuccess = () => { if (!read.result) store.add(candidate, 'local'); };
    tx.oncomplete = () => resolve(read.result ?? candidate);
    tx.onabort = () => reject(tx.error);
  });
}

export async function openList() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('st-qr-list', 2);
    request.onupgradeneeded = ({oldVersion}) => {
      if (oldVersion < 1) {
        request.result.createObjectStore('names', {keyPath:'id'});
        request.result.createObjectStore('images');
      }
      request.result.createObjectStore('keys');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  db.onversionchange = () => db.close();
  try { return {db, key:await getKey(db)}; }
  catch (error) { db.close(); throw error; }
}

function params(iv, id, version, field) {
  return {name:'AES-GCM', iv, additionalData:encoder.encode(JSON.stringify([id,version,field]))};
}

async function encrypt(key, id, version, field, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(params(iv,id,version,field), key, bytes);
  return {iv, data};
}

function decrypt(key, row, field, value) {
  return crypto.subtle.decrypt(params(value.iv,row.id,row.version,field), key, value.data);
}

async function metadata(key, row) {
  if (!row.sealed) return row; // Read the early local prototype until its next renewal.
  const bytes = await decrypt(key,row,'label',row.sealed);
  return {id:row.id, version:row.version, ...JSON.parse(decoder.decode(bytes))};
}

export async function entries({db,key}) {
  const result = await new Promise((resolve, reject) => {
    const request = db.transaction('names').objectStore('names').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const rows = await Promise.all(result.map(row => metadata(key,row)));
  return rows.sort((a,b) => a.name.localeCompare(b.name, 'tr'));
}

export async function readImage({db,key}, id) {
  const pair = await new Promise((resolve, reject) => {
    const tx = db.transaction(['names','images']);
    const meta = tx.objectStore('names').get(id);
    const image = tx.objectStore('images').get(id);
    tx.oncomplete = () => resolve({row:meta.result, image:image.result});
    tx.onabort = () => reject(tx.error);
  });
  if (!pair.row || !pair.image) return null;
  const meta = await metadata(key,pair.row);
  const image = pair.row.sealed ?
    new Blob([await decrypt(key,pair.row,'image',pair.image)], {type:meta.type}) : pair.image;
  return {meta,image};
}

export async function saveImage({db,key}, previous, name, expiry, image) {
  const id = previous?.id ?? crypto.randomUUID();
  const version = crypto.randomUUID();
  const label = encoder.encode(JSON.stringify({name,expiry,type:image.type}));
  const sealed = await encrypt(key,id,version,'label',label);
  const encryptedImage = await encrypt(key,id,version,'image',await image.arrayBuffer());
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['names','images'],'readwrite');
    const names = tx.objectStore('names');
    const current = names.get(id);
    let failure;
    current.onsuccess = () => {
      try {
        if (current.result?.version !== previous?.version) throw new Error('Kayıt değişti. Listeyi yeniden aç.');
        names.put({id,version,sealed});
        tx.objectStore('images').put(encryptedImage,id);
      } catch (error) { failure = error; tx.abort(); }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('Kaydedilemedi.'));
  });
}
