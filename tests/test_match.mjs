import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, ageOn, daysLeft, todayInIndia } from '../site/static/match.js';

const exam = (over = {}) => ({
  age: { min: 21, max: 30, cutoff: '2027-04-01', relax: { OBC: 3, SC: 5, ST: 5 } },
  qualification: { accepts: ['graduation', 'pg'], final_year_ok: false },
  min_marks: null, ...over,
});
const me = (over = {}) => ({ dob: '2000-08-14', qual: 'graduation', category: 'General', marks: null, ...over });
const status = (e, p) => evaluate(e, p).status;

test('age limits include the boundary days', () => {
  assert.equal(status(exam(), me({ dob: '2006-04-01' })), 'yes');
  assert.equal(status(exam(), me({ dob: '2006-04-02' })), 'no');
  assert.equal(status(exam(), me({ dob: '1997-04-01' })), 'yes');
  assert.equal(status(exam(), me({ dob: '1997-03-31' })), 'no');
});
test('category relaxation raises only the upper limit', () => {
  assert.equal(status(exam(), me({ dob: '1995-01-01', category: 'OBC' })), 'yes');
  assert.equal(status(exam(), me({ dob: '2007-01-01', category: 'SC' })), 'no');
});
test('unknown rules are never a yes', () => {
  assert.equal(status(exam({ age: {} }), me()), 'check');
  assert.equal(status(exam({ qualification: null }), me()), 'check');
  const e = exam(); e.age.relax = {};
  assert.equal(status(e, me({ dob: '1995-01-01', category: 'SC' })), 'check');
  assert.equal(status(exam(), me({ dob: '1990-01-01', disability: true })), 'check');
});
test('qualification, final year and marks', () => {
  assert.equal(status(exam(), me({ qual: '12th' })), 'no');
  assert.equal(status(exam(), me({ finalYear: true })), 'check');
  assert.equal(status(exam({ min_marks: 60 }), me()), 'check');
  assert.equal(status(exam({ min_marks: 60 }), me({ marks: 59.9 })), 'no');
  assert.equal(status(exam({ min_marks: 60 }), me({ marks: 60 })), 'yes');
});
test('dates', () => {
  assert.deepEqual(ageOn('2000-08-14', '2027-04-01'), { years: 26, months: 7 });
  assert.equal(daysLeft('2027-01-06', '2027-01-01'), 5);
  assert.equal(todayInIndia(new Date('2026-12-31T20:00:00Z')), '2027-01-01');
});
