const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function until(check, msg) {
  for (let i=0;i<200;i++) { if (check()) return; await wait(50); }
  throw new Error(msg);
}
async function png(color, width = 30, height = 30) {
  const canvas = document.createElement('canvas');
  canvas.width=width; canvas.height=height;
  const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,width,height);
  return new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
}
async function checkPhoneSizes(frame) {
  const doc = frame.contentDocument;
  const image = doc.getElementById('picture');
  await image.decode();
  for (const [width, height] of [[393, 650], [740, 320]]) {
    frame.style.width = width + 'px';
    frame.style.height = height + 'px';
    const middle = image.getBoundingClientRect();
    if (middle.width > width * 0.82 && middle.height > height * 0.65) {
      throw Error('Default QR fills the phone instead of leaving room around the image');
    }
    let previousScale = 0;
    for (const label of ['Küçük', 'Orta', 'Büyük']) {
      const choice = Array.from(doc.querySelectorAll('#viewer label')).find(el => el.textContent.trim() === label);
      if (!choice) throw Error('Missing QR size choice: ' + label);
      choice.click();
      const box = image.getBoundingClientRect();
      const close = doc.getElementById('close').getBoundingClientRect();
      const size = choice.getBoundingClientRect();
      const viewer = doc.getElementById('viewer');
      const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
      if (scale <= previousScale || frame.contentWindow.getComputedStyle(image).objectFit !== 'contain' ||
          box.left < 0 || box.top < 0 || box.right > width || box.bottom > height ||
          close.bottom > height || size.bottom > height || viewer.scrollWidth > viewer.clientWidth + 1 ||
          viewer.scrollHeight > viewer.clientHeight + 1) throw Error('QR or controls do not fit at ' + label);
      previousScale = scale;
    }
    doc.querySelector('#viewer input[value="medium"]').click();
  }
}
export async function testList() {
  const frame=document.createElement('iframe');document.body.append(frame);
  const app=id=>frame.contentDocument.getElementById(id);
  async function nav(version = 1) {
    const loaded=new Promise(resolve=>frame.onload=resolve);
    frame.src='/index.html?liste=' + version;await loaded;
    await until(()=>app('add') && !app('add').disabled,'Passwordless list did not open');
    if (frame.contentDocument.querySelector('input[type=password]')) throw new Error('Unexpected password prompt');
  }
  async function choose(blob) {
    const win=frame.contentWindow;
    const dt=new win.DataTransfer();dt.items.add(new win.File([blob],'synthetic.png',{type:'image/png'}));
    app('file').files=dt.files;app('file').dispatchEvent(new win.Event('change'));
    await until(()=>!app('save').disabled,'Image rejected');
  }
  async function show(expected, checkSizes = false) {
    app('list').querySelector('button').click();
    await until(()=>app('viewer').open,'Tap failed to open image');
    const bytes=new Uint8Array(await (await fetch(app('picture').src)).arrayBuffer());
    const oracle=new Uint8Array(await expected.arrayBuffer());
    if(bytes.length!==oracle.length||!bytes.every((b,i)=>b===oracle[i]))throw new Error('Wrong QR image');
    if (checkSizes) await checkPhoneSizes(frame);
    app('close').click();
  }
  try {
    await nav();const a=await png('black',1179,2556),b=await png('white');
    app('add').click();app('name').value='Deneme';await choose(a);app('save').click();
    await until(()=>app('list').textContent.includes('Deneme'),'Save failed');await show(a, true);
    const {openList} = await import('../src/list-store.mjs');
    const store = await openList();
    try {
      const stored = await new Promise((resolve,reject) => {
        const request = store.db.transaction('names').objectStore('names').getAll();
        request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error);
      });
      if (store.key.extractable || stored[0].name || !stored[0].sealed?.data) throw Error('Unprotected list storage');
    } finally { store.db.close(); }
    app('list').querySelector('button.quiet').click();await choose(b);
    const prototype=frame.contentWindow.IDBObjectStore.prototype, put=prototype.put;
    prototype.put=function(...args) {
      const req=put.apply(this,args);
      if(this.name==='images') req.addEventListener('success',()=>this.transaction.abort());
      return req;
    };
    try { app('save').click();await until(()=>app('error').textContent.length>0,'Failed save not reported'); }
    finally { prototype.put=put; }
    app('cancel').click();await show(a);
    app('list').querySelector('button.quiet').click();await choose(b);app('save').click();
    await until(()=>!app('editor').open,'Replacement failed');await show(b);
    await fetch('/test-offline',{method:'POST'});
    await nav(2);await show(b, true);
    await fetch('/step',{method:'POST',body:'PASS passwordless save, one-tap display, failed renewal rollback, replacement and offline reopening'});
  } finally {await fetch('/test-online',{method:'POST'});frame.remove();}
}

export async function checkListRestart() {
  const frame = document.createElement('iframe');
  const loaded = new Promise(resolve => { frame.onload = resolve; });
  frame.src = '/index.html?liste=1';
  document.body.append(frame);
  try {
    await loaded;
    const get = id => frame.contentDocument.getElementById(id);
    await until(() => get('list')?.textContent.includes('Deneme'), 'Saved name lost after restart');
    get('list').querySelector('button').click();
    await until(() => get('viewer').open && get('picture').naturalWidth === 30, 'Saved image or key lost after restart');
    await fetch('/step',{method:'POST',body:'PASS saved list and QR reopen without a password after browser restart'});
  } finally {
    frame.remove();
  }
}
