const test = require('node:test');
const assert = require('node:assert/strict');
const { DAYS, EVERY_DAY, isValidMask, daysToMask, maskToDays, parseDays, describeDays } = require('./schedule');

test('every day is 127 and each day is one bit, Monday first', () => {
  assert.equal(EVERY_DAY, 127);
  assert.equal(daysToMask(DAYS), 127);
  assert.deepEqual(DAYS.map((day) => daysToMask([day])), [1, 2, 4, 8, 16, 32, 64]);
});

test('mask and days convert both ways, in week order whatever the input order', () => {
  assert.equal(daysToMask(['fri', 'mon', 'wed']), 1 + 4 + 16);
  assert.deepEqual(maskToDays(21), ['mon', 'wed', 'fri']);
  for (let mask = 1; mask <= 127; mask++) assert.equal(daysToMask(maskToDays(mask)), mask);
});

test('isValidMask: whole numbers from 1 to 127 only', () => {
  for (const ok of [1, 64, 127]) assert.equal(isValidMask(ok), true);
  for (const bad of [0, 128, -1, 1.5, '127', null, undefined, NaN]) assert.equal(isValidMask(bad), false);
  assert.deepEqual(maskToDays(0), []);
  assert.deepEqual(maskToDays(200), []);
});

test('parseDays: one value, several values, duplicates', () => {
  assert.deepEqual(parseDays({ days: 'mon' }), { mask: 1 });
  assert.deepEqual(parseDays({ days: ['wed', 'mon', 'fri'] }), { mask: 21 });
  assert.deepEqual(parseDays({ days: ['mon', 'mon'] }), { mask: 1 });
  assert.deepEqual(parseDays({ days: DAYS }), { mask: 127 });
});

test('parseDays: nothing chosen, an unknown day, or a strange body is an error and never a mask', () => {
  for (const body of [{}, { days: [] }, undefined, null, 'mon', 5]) assert.match(parseDays(body).error, /at least one day/);
  for (const body of [{ days: 'monday' }, { days: ['mon', 'xyz'] }, { days: [1] }, { days: { 0: 'mon' } }, { days: 'MON' }]) {
    const result = parseDays(body);
    assert.ok(result.error, JSON.stringify(body));
    assert.equal('mask' in result, false);
  }
});

test('describeDays: "Every day" or the chosen days in week order; a bad value reads as every day', () => {
  assert.equal(describeDays(127), 'Every day');
  assert.equal(describeDays(1), 'Mon');
  assert.equal(describeDays(21), 'Mon, Wed, Fri');
  assert.equal(describeDays(96), 'Sat, Sun');
  for (const bad of [0, undefined, null, 999, '5']) assert.equal(describeDays(bad), 'Every day');
});
