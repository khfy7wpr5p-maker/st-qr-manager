// Exercise the organizer through its real forms in a same-origin frame.
const pass = 'synthetic roster browser password';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await wait(50);
  }
  throw new Error(label);
}

export async function runRoster() {
  const frame = document.createElement('iframe');
  frame.width = '375';
  frame.height = '700';
  frame.src = '/src/defter.html';
  const loaded = new Promise(resolve => frame.onload = resolve);
  document.body.append(frame);
  await loaded;
  const doc = frame.contentDocument;
  const el = id => doc.getElementById(id);
  const click = id => el(id).click();
  const fill = (id, value) => { el(id).value = value; };
  const submit = id => el(id).requestSubmit();
  const has = (id, text) => el(id)?.textContent.includes(text);
  const button = (id, name) => [...el(id).querySelectorAll('button')].find(b => b.textContent.includes(name));
  const ready = () => !el('workspace').hidden && !el('workspace').inert;
  const saved = check => until(() => ready() && check(), 'Save or repaint failed');
  try {
    if (!el('gate')) throw new Error('Organizer entry page is missing');
    click('gate-mode');
    fill('pass', pass); fill('repeat-pass', pass);
    submit('access');
    await saved(() => !el('today').hidden);
    click('nav-plan');
    fill('course-name', 'Eğitim grubu'); submit('new-course');
    await saved(() => has('group-title', 'Eğitim grubu'));
    fill('student-name', 'Sentetik öğrenci'); submit('new-student');
    await saved(() => has('members', 'Sentetik öğrenci'));
    const {schoolDay} = await import('../src/roster.mjs');
    fill('weekday', String(schoolDay().day)); fill('time', '15:20'); submit('new-slot');
    await saved(() => has('slots', '15:20'));
    if (doc.documentElement.scrollWidth > doc.documentElement.clientWidth) throw new Error('Weekly form overflows a phone viewport');
    click('nav-today');
    button('daily-list', 'Eğitim grubu').click();
    if (el('pick-card').hidden === false) throw new Error('Student preselected');
    button('daily-members', 'Sentetik öğrenci').click();
    if (!has('pick-name', 'Sentetik öğrenci') || has('daily-members', 'Onaylandı')) throw new Error('Unconfirmed choice was marked');
    if (doc.documentElement.scrollWidth > doc.documentElement.clientWidth) throw new Error('Daily form overflows a phone viewport');
    click('confirm-pick');
    await saved(() => has('daily-members', 'Onaylandı'));
    button('daily-members', 'Sentetik öğrenci').click();
    if (!has('confirm-pick', 'Onayı geri al')) throw new Error('Confirmed presence must be reversible');
    click('confirm-pick');
    await saved(() => !has('daily-members', 'Onaylandı'));
    button('daily-members', 'Sentetik öğrenci').click();
    click('confirm-pick');
    await saved(() => has('daily-members', 'Onaylandı'));
    const {testQr} = await import('./qr.mjs');
    await testQr(frame);
    click('lock');
    if (!el('workspace').hidden || doc.body.textContent.includes('Sentetik öğrenci') ||
        el('student-name').value || el('pass').value) throw new Error('Lock retained sensitive data');
    fill('pass', 'wrong synthetic password'); submit('access');
    await until(() => !el('gate').inert && has('status', 'açılamadı'), 'Wrong password not rejected');
    fill('pass', pass); submit('access');
    await saved(() => has('daily-list', 'Eğitim grubu'));
    button('daily-list', 'Eğitim grubu').click();
    if (!has('daily-members', 'Sentetik öğrenci') || has('daily-members', 'Onaylandı')) throw new Error('Locked selection carried over');
    await fetch('/step', {method:'POST', body:'PASS Turkish organizer setup, weekly groups, manual selection, lock and authenticated reopen'});
    const secondFrame = document.createElement('iframe');
    secondFrame.src = '/src/defter.html';
    const opened = new Promise(resolve => secondFrame.onload = resolve);
    document.body.append(secondFrame);
    try {
      await opened;
      const peer = id => secondFrame.contentDocument.getElementById(id);
      peer('pass').value = pass;
      peer('access').requestSubmit();
      await until(() => !peer('workspace').hidden && !peer('workspace').inert, 'Second session failed to open');
      peer('nav-plan').click();
      peer('group-list').querySelector('button').click();
      button('daily-members', 'Sentetik öğrenci').click();
      peer('members').querySelector('button').click();
      await until(() => !peer('workspace').inert && !peer('members').textContent.includes('Sentetik öğrenci'), 'Enrollment removal failed');
      click('confirm-pick');
      await until(() => el('workspace').hidden && has('status', 'değişti'), 'Stale confirmation was accepted');
      if (doc.body.textContent.includes('Sentetik öğrenci')) throw new Error('Conflict retained names');
      await fetch('/step', {method:'POST', body:'PASS enrollment removed in second window invalidates stale confirmation'});
    } finally {
      secondFrame.remove();
    }
  } finally {
    frame.remove();
  }
}

export async function checkRosterRestart() {
  const frame = document.createElement('iframe');
  frame.width = '375';
  frame.height = '700';
  frame.src = '/src/defter.html';
  const loaded = new Promise(resolve => frame.onload = resolve);
  document.body.append(frame);
  try {
    await loaded;
    const el = id => frame.contentDocument.getElementById(id);
    if (!el('workspace').hidden || el('pass').value) throw new Error('Program reopened unlocked');
    el('pass').value = pass;
    el('access').requestSubmit();
    await until(() => !el('workspace').inert && !el('workspace').hidden, 'Stored roster did not reopen');
    el('nav-plan').click();
    el('group-list').querySelector('button').click();
    if (!el('slots').textContent.includes('15:20') || el('members').textContent.includes('Sentetik öğrenci') ||
        !el('existing-student').textContent.includes('Sentetik öğrenci')) throw new Error('Restart lost the saved schedule or enrollment');
    await fetch('/step', {method:'POST', body:'PASS browser restart opens locked and recovers the encrypted weekly roster'});
  } finally {
    frame.remove();
  }
}
