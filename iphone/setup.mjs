import {openQrStore,saveQr} from '../src/storage.mjs';
import {emptyPlan,addCourse,addStudent,addLesson,encodePlan} from '../src/roster.mjs';

const form = document.getElementById('setup');
const message = document.getElementById('result');
form.onsubmit = async event => {
  event.preventDefault();
  if (form.inert) return;
  const password = document.getElementById('password').value;
  if (password !== document.getElementById('repeat').value) {
    message.textContent = 'Parolalar eşleşmiyor.';
    return;
  }
  form.inert = true;
  let db, bytes;
  try {
    const plan = emptyPlan();
    const course = addCourse(plan, 'Deneme Gitar Grubu');
    addStudent(plan, course.id, 'Test Öğrencisi');
    for (let day = 1; day <= 7; day++) addLesson(plan, course.id, day, '12:00');
    bytes = encodePlan(plan);
    db = await openQrStore('st-qr-manager-program');
    await saveQr(db,'e33a2040-1997-4fa7-b412-a97ea23f4a3f',null,bytes,password);
    message.textContent = 'Deneme programı hazır. Görselleri indirip ders defterini aç.';
  } catch (error) {
    message.textContent = error.name === 'QrConflictError' ?
      'Bu cihazda program zaten var. Ders defterini mevcut parolanla aç.' :
      'Deneme programı hazırlanamadı. Cihaz depolamasını kontrol et.';
  } finally {
    bytes?.fill(0);
    db?.close();
    form.reset();
    form.inert = false;
  }
};
