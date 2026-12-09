import {openStudentQr, closeQr, notifyRosterChange, checkQrDay} from './qr-dialog.mjs';
import {openQrStore, readQr, saveQr} from './storage.mjs';
import {days, emptyPlan, schoolDay, addCourse, addStudent, enroll, addLesson,
  todaysLessons, canConfirm, encodePlan, decodePlan, PlanError} from './roster.mjs';

// One encrypted document in its own database, independent of student QR slots.
const PLAN_ID = 'e33a2040-1997-4fa7-b412-a97ea23f4a3f';
const $ = id => document.getElementById(id);
const titleDate = new Intl.DateTimeFormat('tr-TR', {dateStyle:'full', timeZone:'Europe/Istanbul'});
let session = null;
let creating = false;
let working = false;
let generation = 0;
let focusAfterTask = null;
let view = 'today';
let groupId = null;
let lessonId = null;
let pick = null;
let date = null;
const confirmed = new Set();

function status(message) { $('status').textContent = message; }

function focusControl(id) {
  if (working) focusAfterTask = id;
  else $(id).focus();
}

function node(tag, text) {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function action(text, callback, style = 'row-button') {
  const button = node('button', text);
  button.type = 'button';
  button.className = style;
  button.addEventListener('click', callback);
  return button;
}

function rows(id, children, empty) {
  const hint = node('p', empty);
  hint.className = 'empty';
  $(id).replaceChildren(...(children.length ? children : [hint]));
}

function option(value, text) {
  const item = node('option', text);
  item.value = value;
  return item;
}

function selectRow(text, selected, callback) {
  const el = action(text, callback);
  el.setAttribute('aria-pressed', String(selected));
  return el;
}

function resetSelection() {
  lessonId = null;
  pick = null;
  confirmed.clear();
}

function setMode(create) {
  creating = create;
  $('repeat-label').hidden = !create;
  $('repeat-pass').required = create;
  $('access-action').textContent = create ? 'Parolayı kaydet ve oluştur' : 'Programı aç';
  $('gate-mode').textContent = create ? 'Kayıtlı programı aç' : 'İlk kez kullanıyorum · Program oluştur';
  $('gate-hint').textContent = create ?
    'En az 16 karakterli bir parola belirle. Program ve öğrenci listesi bu cihazda şifreli saklanır.' :
    'Bu cihazdaki ders programını açmak için parolanı gir.';
  $('pass').autocomplete = create ? 'new-password' : 'current-password';
  $('access').reset();
}

function lock(message = '') {
  generation++;
  closeQr();
  session?.db.close();
  session = null;
  groupId = null;
  date = null;
  view = 'today';
  resetSelection();
  for (const id of ['daily-list','daily-title','daily-members','pick-name','group-list','group-title',
    'members','slots','existing-student','date-label']) $(id).replaceChildren();
  for (const form of document.forms) form.reset();
  for (const id of ['lock','workspace','daily-detail','pick-card','group']) $(id).hidden = true;
  $('gate').hidden = false;
  setMode(false);
  status(message);
  focusControl('pass');
}

async function task(progress, run) {
  if (working) return;
  working = true;
  const started = generation;
  $('gate').inert = $('workspace').inert = true;
  status(progress);
  try {
    await run(started);
  } catch (error) {
    if (started !== generation) return;
    if (error.name === 'QrConflictError') {
      lock('Program başka bir işlemde değişti. Güncel programı açıp değişikliğini yeniden yap.');
    } else {
      status(error instanceof PlanError ? error.message :
        session ? 'İşlem tamamlanamadı. Programı yeniden açıp kaydı kontrol edin.' :
          'Program açılamadı. Parolayı ve cihaz depolamasını kontrol edin.');
    }
  } finally {
    working = false;
    $('gate').inert = $('workspace').inert = false;
    if (focusAfterTask) $(focusAfterTask).focus();
    focusAfterTask = null;
  }
}

async function saveDocument(db, version, plan, password) {
  const bytes = encodePlan(plan);
  try { return await saveQr(db, PLAN_ID, version, bytes, password); }
  finally { bytes.fill(0); }
}

function readDocument(row) {
  try { return decodePlan(row.payload); }
  finally { row.payload.fill(0); }
}

$('gate-mode').onclick = () => { setMode(!creating); status(''); $('pass').focus(); };
$('lock').onclick = () => { lock('Program kilitlendi.'); };
$('access').onsubmit = event => {
  event.preventDefault();
  task('Program açılıyor…', async started => {
    const password = $('pass').value;
    if (creating && password !== $('repeat-pass').value) throw new PlanError('Parolalar eşleşmiyor.');
    const db = await openQrStore('st-qr-manager-program');
    try {
      let plan, version;
      if (creating) {
        plan = emptyPlan();
        version = await saveDocument(db, null, plan, password);
      } else {
        const row = await readQr(db, PLAN_ID, password);
        if (!row) throw new PlanError('Bu cihazda program bulunamadı. İlk kullanım için program oluştur.');
        plan = readDocument(row);
        version = row.version;
      }
      if (generation !== started) return;
      session = {db, password, version, plan};
      $('access').reset();
      $('gate').hidden = true;
      $('workspace').hidden = $('lock').hidden = false;
      changeView('today');
    } finally {
      if (session?.db !== db) db.close();
    }
  });
};

function syncDay() {
  const today = schoolDay();
  if (date !== today.date) { closeQr(); resetSelection(); date = today.date; }
  return today;
}

function changeView(next) {
  view = next;
  pick = null;
  $('today').hidden = next !== 'today';
  $('program').hidden = next !== 'program';
  $('nav-today').setAttribute('aria-current', next === 'today' ? 'page' : 'false');
  $('nav-plan').setAttribute('aria-current', next === 'program' ? 'page' : 'false');
  status('');
  paint();
  focusControl(next === 'today' ? 'today-title' : 'program-title');
}

function showLesson(id) {
  lessonId = id;
  pick = null;
  status('');
  paint();
  if (!$('daily-detail').hidden) $('daily-title').focus();
}

function showStudent(id) {
  const candidate = {date, lessonId, studentId:id};
  if (!canConfirm(session.plan, candidate)) { paint(); return; }
  pick = candidate;
  status('');
  paint();
  $('pick-name').focus();
}

const confirmationKey = (lesson, student) => lesson + '/' + student;

function paintToday(today) {
  const plan = session.plan;
  const lessons = todaysLessons(plan, today.day);
  $('date-label').textContent = titleDate.format(new Date(today.date + 'T12:00:00Z'));
  const cards = lessons.map(l => {
    const group = plan.courses.find(c => c.id === l.courseId);
    const el = selectRow('', lessonId === l.id, () => showLesson(l.id));
    el.append(node('strong', l.time), node('span', group.name));
    return el;
  });
  rows('daily-list', cards, 'Bugün için ders planlanmamış.');
  if (!cards.length) $('daily-list').append(action('Haftalık programı düzenle', () => changeView('program'), 'link-button'));
  const active = lessons.find(l => l.id === lessonId);
  $('daily-detail').hidden = !active;
  $('pick-card').hidden = !pick;
  if (!active) return;
  const course = plan.courses.find(c => c.id === active.courseId);
  $('daily-title').textContent = course.name + ' · ' + active.time;
  const students = plan.students.filter(s => course.studentIds.includes(s.id));
  rows('daily-members', students.map(s => {
    const el = selectRow(s.name, pick?.studentId === s.id, () => showStudent(s.id));
    if (confirmed.has(confirmationKey(lessonId, s.id))) el.append(node('small', 'Onaylandı'));
    return el;
  }), 'Bu gruba henüz öğrenci eklenmemiş.');
  if (pick) {
    const alreadyPresent = confirmed.has(confirmationKey(lessonId, pick.studentId));
    $('pick-name').textContent = students.find(s => s.id === pick.studentId)?.name ?? '';
    $('pick-hint').textContent = alreadyPresent ? 'Bu öğrenci için geliş onaylandı.' : 'Bu ders için gelişini onaylıyor musun?';
    $('show-qr').hidden = !alreadyPresent;
    $('confirm-pick').textContent = alreadyPresent ? 'Onayı geri al' : 'Geldiğini onayla';
  }
}

$('confirm-pick').onclick = () => task('Güncel liste kontrol ediliyor…', async started => {
  const candidate = pick;
  if (!await currentRoster(started)) return;
  if (!canConfirm(session.plan, candidate)) { paint(); throw new PlanError('Ders günü değişti. Bugünkü dersi tekrar seçin.'); }
  const key = confirmationKey(candidate.lessonId, candidate.studentId);
  const undo = confirmed.has(key);
  if (undo) confirmed.delete(key);
  else confirmed.add(key);
  pick = undo ? null : candidate;
  paint();
  status(undo ? 'Geliş onayı geri alındı.' : 'Öğrencinin gelişi bu oturum için onaylandı.');
  focusControl('daily-title');
});

function edit(mutator, after) {
  return task('Değişiklik kaydediliyor…', async started => {
    const {db, plan, version, password} = session;
    const updated = structuredClone(plan);
    const result = mutator(updated);
    const next = await saveDocument(db, version, updated, password);
    if (started !== generation) return;
    notifyRosterChange();
    session.plan = updated;
    session.version = next;
    after?.(result);
    pick = null;
    paint();
    status('Değişiklik kaydedildi.');
  });
}

function removeRow(title, verb, onClick) {
  const row = node('div', '');
  row.className = 'row';
  const button = action(verb, onClick, 'quiet');
  button.setAttribute('aria-label', title + ' · ' + verb);
  row.append(node('span', title), button);
  return row;
}

function selectGroup(id) {
  groupId = id;
  $('new-student').reset();
  $('new-slot').reset();
}

async function currentRoster(started) {
  if (!session || started !== generation) return false;
  const {db, password, version} = session;
  const row = await readQr(db, PLAN_ID, password);
  row?.payload.fill(0);
  if (started !== generation) return false;
  if (!row || row.version.token !== version.token || row.version.revision !== version.revision) {
    throw new DOMException('Roster changed', 'QrConflictError');
  }
  return true;
}

function studentQr(student, viewer) {
  const candidate = pick;
  const courseId = groupId;
  task('QR kaydı açılıyor…', async started => {
    async function verifySelection() {
      if (!await currentRoster(started)) throw new PlanError('Oturum kapandı.');
      const valid = viewer ? candidate?.studentId === student.id && canConfirm(session.plan, candidate)
        && confirmed.has(confirmationKey(candidate.lessonId, student.id)) :
        session.plan.courses.some(c => c.id === courseId && c.studentIds.includes(student.id));
      if (!valid) throw new PlanError('Güncel dersi ve öğrenciyi tekrar seç.');
    }
    await openStudentQr({id:student.id, name:student.name, password:session.password,
      viewer, verifySelection, report:status});
    if (started === generation) status('');
  });
}

$('show-qr').onclick = () => {
  const student = session?.plan.students.find(s => s.id === pick?.studentId);
  if (student) studentQr(student, true);
};

function memberRow(student, remove) {
  const row = removeRow(student.name, 'Gruptan çıkar', remove);
  const button = action('QR ekle / yenile', () => studentQr(student, false), 'secondary');
  button.setAttribute('aria-label', student.name + ' · QR ekle veya yenile');
  row.append(button);
  return row;
}

function paintProgram() {
  const plan = session.plan;
  rows('group-list', plan.courses.map(c => selectRow(c.name, groupId === c.id, () => {
    selectGroup(c.id);
    status(''); paint(); $('group-title').focus();
  })), 'İlk ders grubunu aşağıdan ekle.');
  const group = plan.courses.find(c => c.id === groupId);
  $('group').hidden = !group;
  if (!group) return;
  $('group-title').textContent = group.name;
  const slots = plan.lessons.filter(l => l.courseId === group.id).sort((a,b) => a.day-b.day || a.time.localeCompare(b.time));
  rows('slots', slots.map(l => removeRow(days[l.day-1] + ' · ' + l.time, 'Saati kaldır',
    () => edit(draft => { draft.lessons = draft.lessons.filter(x => x.id !== l.id); }))), 'Ders saati eklenmemiş.');
  rows('members', plan.students.filter(s => group.studentIds.includes(s.id)).map(s =>
    memberRow(s, () => edit(draft => {
      const c = draft.courses.find(c => c.id === group.id);
      c.studentIds = c.studentIds.filter(id => id !== s.id);
    }, () => { for (const slot of slots) confirmed.delete(confirmationKey(slot.id, s.id)); }))), 'Gruba kayıtlı öğrenci yok.');
  const available = plan.students.filter(s => !group.studentIds.includes(s.id));
  $('enrollment').hidden = !available.length;
  $('existing-student').replaceChildren(option('', 'Öğrenci seç'), ...available.map(s => option(s.id, s.name)));
}

function paint() {
  const today = syncDay();
  if (view === 'today') paintToday(today);
  else paintProgram();
}

function form(id, mutate, after) {
  $(id).onsubmit = event => {
    event.preventDefault();
    edit(mutate, result => { $(id).reset(); after?.(result); });
  };
}

$('weekday').replaceChildren(...days.map((text, i) => option(String(i+1), text)));
form('new-course', plan => addCourse(plan, $('course-name').value), course => selectGroup(course.id));
form('new-slot', plan => addLesson(plan, groupId, Number($('weekday').value), $('time').value));
form('new-student', plan => addStudent(plan, groupId, $('student-name').value));
form('enrollment', plan => enroll(plan, groupId, $('existing-student').value));
$('nav-today').onclick = () => changeView('today');
$('nav-plan').onclick = () => changeView('program');
function checkDay() {
  checkQrDay();
  if (session && date !== schoolDay().date) { paint(); status('Yeni günün dersleri açıldı.'); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDay(); });
window.addEventListener('pagehide', () => lock());
window.addEventListener('pageshow', event => { if (event.persisted) lock(); });
setInterval(checkDay, 15000);

async function prepareOffline() {
  try {
    await navigator.serviceWorker.register(new URL('../sw.js', import.meta.url));
    await navigator.serviceWorker.ready;
    $('offline-state').textContent = 'Çevrimdışı kullanıma hazır';
  } catch {
    $('offline-state').textContent = 'Çevrimdışı hazırlık için bu sayfayı desteklenen bir tarayıcıda bağlantı varken aç.';
  }
}
prepareOffline();
