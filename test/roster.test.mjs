import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as model from '../src/roster.mjs';

function fixture() {
  const plan = model.emptyPlan();
  const guitar = model.addCourse(plan, ' Gitar ');
  const violin = model.addCourse(plan, 'Keman');
  const student = model.addStudent(plan, guitar.id, 'Örnek A');
  return {plan, guitar, violin, student};
}

test('Istanbul midnight changes the daily roster, including Sunday to Monday', () => {
  assert.equal(model.schoolDay(new Date('2026-12-06T20:59:59Z')).day, 7);
  assert.deepEqual(model.schoolDay(new Date('2026-12-06T21:00:00Z')), {date:'2026-12-07', day:1});
});

test('weekly slots filter by local weekday and sort by time without mutating the plan', () => {
  const {plan, guitar, violin} = fixture();
  const late = model.addLesson(plan, guitar.id, 2, '18:00');
  const early = model.addLesson(plan, violin.id, 2, '09:30');
  model.addLesson(plan, violin.id, 3, '09:30');
  assert.deepEqual(model.todaysLessons(plan, 2).map(l => l.id), [early.id, late.id]);
  assert.equal(plan.lessons[0].id, late.id);
  assert.throws(() => model.addLesson(plan, guitar.id, 2, '18:00'));
  assert.throws(() => model.addLesson(plan, guitar.id, 8, '18:00'));
  assert.throws(() => model.addLesson(plan, guitar.id, 2, '24:00'));
});

test('enrollment uses a stable student id across groups and rejects ambiguous duplicates', () => {
  const {plan, guitar, violin, student} = fixture();
  model.enroll(plan, violin.id, student.id);
  assert.equal(plan.students.length, 1);
  assert.deepEqual(violin.studentIds, [student.id]);
  assert.throws(() => model.enroll(plan, guitar.id, student.id));
  assert.throws(() => model.enroll(plan, guitar.id, crypto.randomUUID()));
  assert.throws(() => model.addStudent(plan, violin.id, ' örnek a '));
  assert.throws(() => model.addCourse(plan, 'GİTAR'));
});

test('presence requires today’s active lesson and an enrolled student', () => {
  const {plan, guitar, violin, student} = fixture();
  const lesson = model.addLesson(plan, guitar.id, 2, '12:00');
  const other = model.addLesson(plan, violin.id, 2, '13:00');
  const now = new Date('2026-12-08T10:00Z');
  const pick = {date:'2026-12-08', lessonId:lesson.id, studentId:student.id};
  assert.equal(model.canConfirm(plan, pick, now), true);
  for (const change of [{lessonId:other.id}, {studentId:crypto.randomUUID()}, {date:'2026-12-01'}]) {
    assert.equal(model.canConfirm(plan, {...pick, ...change}, now), false);
  }
  assert.equal(model.canConfirm(plan, pick, new Date('2026-12-08T21:00Z')), false);
});

test('persisted plan round trips; incompatible or inconsistent data fails closed', () => {
  const {plan, guitar} = fixture();
  model.addLesson(plan, guitar.id, 3, '14:00');
  assert.deepEqual(model.decodePlan(model.encodePlan(plan)), plan);
  for (const invalid of [{...plan, schema:2}, {...plan, courses:[]},
    {...plan, students:[...plan.students, plan.students[0]]},
    {...plan, lessons:[{...plan.lessons[0],day:0}]},
    {...plan, courses:[{...guitar,studentIds:[crypto.randomUUID()]}]}]) {
    assert.throws(() => model.decodePlan(new TextEncoder().encode(JSON.stringify(invalid))));
  }
});
