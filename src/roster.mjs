import {istanbulDate} from './expiry.mjs';
import {assertRecordId} from './vault.mjs';

export const days = ['Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi','Pazar'];
export const emptyPlan = () => ({schema:1, courses:[], students:[], lessons:[]});
export class PlanError extends Error {}

export function schoolDay(now = new Date()) {
  const date = istanbulDate(now);
  if (!date) throw new PlanError('Cihazın tarihini kontrol edin.');
  return {date, day:new Date(date + 'T00:00:00Z').getUTCDay() || 7};
}

function label(text) {
  if (typeof text !== 'string') throw new PlanError('Bir ad girin.');
  const value = text.normalize('NFC').trim();
  if (!value || value.length > 80) throw new PlanError('1–80 karakterlik bir ad girin.');
  return value;
}

const nameKey = text => label(text).toLocaleLowerCase('tr-TR');

function uniqueName(items, text) {
  const name = label(text);
  if (items.some(item => nameKey(item.name) === nameKey(name))) {
    throw new PlanError('Bu ad zaten kayıtlı. Mevcut kaydı seçin veya ayırt edici bir ad girin.');
  }
  return name;
}

function courseById(plan, id) {
  const course = plan.courses.find(item => item.id === id);
  if (!course) throw new PlanError('Bir ders grubu seçin.');
  return course;
}

export function addCourse(plan, text) {
  const course = {id:crypto.randomUUID(), name:uniqueName(plan.courses, text), studentIds:[]};
  plan.courses.push(course);
  return course;
}

export function addStudent(plan, courseId, text) {
  const course = courseById(plan, courseId);
  const student = {id:crypto.randomUUID(), name:uniqueName(plan.students, text)};
  plan.students.push(student);
  course.studentIds.push(student.id);
  return student;
}

export function enroll(plan, courseId, studentId) {
  const course = courseById(plan, courseId);
  if (!plan.students.some(s => s.id === studentId) || course.studentIds.includes(studentId)) {
    throw new PlanError('Gruba eklemek için kayıtlı bir öğrenci seçin.');
  }
  course.studentIds.push(studentId);
}

function validSlot(day, time) {
  return Number.isInteger(day) && day >= 1 && day <= 7 &&
    typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function addLesson(plan, courseId, day, time) {
  courseById(plan, courseId);
  if (!validSlot(day, time)) throw new PlanError('Geçerli bir gün ve saat seçin.');
  if (plan.lessons.some(l => l.courseId === courseId && l.day === day && l.time === time)) {
    throw new PlanError('Bu ders saati zaten programda.');
  }
  const lesson = {id:crypto.randomUUID(), courseId, day, time};
  plan.lessons.push(lesson);
  return lesson;
}

export function todaysLessons(plan, day) {
  return plan.lessons.filter(l => l.day === day).sort((a,b) => a.time.localeCompare(b.time));
}

export function canConfirm(plan, pick, now = new Date()) {
  const {day,date} = schoolDay(now);
  const lesson = plan.lessons.find(l => l.id === pick?.lessonId && l.day === day);
  return Boolean(lesson && pick.date === date &&
    courseById(plan, lesson.courseId).studentIds.includes(pick.studentId));
}

function distinct(items) { return new Set(items).size === items.length; }

function validate(plan) {
  const {schema, students, courses, lessons} = plan;
  const lists = [students, courses, lessons];
  if (schema !== 1 || !lists.every(Array.isArray)) throw new Error('Unsupported plan');
  for (const list of lists) {
    for (const item of list) assertRecordId(item.id);
    if (!distinct(list.map(item => item.id))) throw new Error('Duplicate ID');
  }
  for (const list of [courses, students]) {
    if (!distinct(list.map(item => nameKey(item.name)))) throw new Error('Duplicate name');
  }
  const studentIds = new Set(students.map(item => item.id));
  const courseIds = new Set(courses.map(item => item.id));
  for (const course of courses) {
    if (!Array.isArray(course.studentIds) || !distinct(course.studentIds) ||
        !course.studentIds.every(id => studentIds.has(id))) throw new Error('Invalid enrollment');
  }
  const slots = new Set();
  for (const {courseId, day, time} of lessons) {
    const key = [courseId, day, time].join('/');
    if (!courseIds.has(courseId) || !validSlot(day, time) || slots.has(key)) throw new Error('Invalid lesson');
    slots.add(key);
  }
  return plan;
}

export function encodePlan(plan) {
  return new TextEncoder().encode(JSON.stringify(validate(plan)));
}

export function decodePlan(bytes) {
  return validate(JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes)));
}
