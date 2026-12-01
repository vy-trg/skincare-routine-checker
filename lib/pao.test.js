const test = require('node:test');
const assert = require('node:assert/strict');
const { PAO_CHOICES, PAO_MAX, parseIsoDate, parseOpenedOn, parsePaoMonths, addMonths, describePao } = require('./pao');

const today = new Date(Date.UTC(2026, 11, 2)); // 2 Dec 2026

test('parseIsoDate: only real calendar dates written YYYY-MM-DD', () => {
  assert.equal(parseIsoDate('2026-10-12'), '2026-10-12');
  assert.equal(parseIsoDate('2028-02-29'), '2028-02-29');
  for (const bad of ['2026-02-30', '2027-02-29', '2026-13-01', '2026-00-10', '2026-1-3', '12/10/2026', '', 'abc', null, undefined, ['2026-10-12'], 20261012, '1800-01-01']) assert.equal(parseIsoDate(bad), null, String(bad));
});

test('parseOpenedOn: blank is fine, a bad date or one in the future is an error with words that say how to fix it', () => {
  assert.deepEqual(parseOpenedOn('', today), { value: '' });
  assert.deepEqual(parseOpenedOn(undefined, today), { value: '' });
  assert.deepEqual(parseOpenedOn(' 2026-12-02 ', today), { value: '2026-12-02' });
  assert.deepEqual(parseOpenedOn('2026-12-03', today), { value: '2026-12-03' }, 'one day ahead of UTC is allowed (time zones)');
  assert.match(parseOpenedOn('2026-12-04', today).error, /cannot be in the future/);
  assert.match(parseOpenedOn('2026-02-30', today).error, /Enter the date/);
  assert.match(parseOpenedOn(['x'], today).value, /^$/, 'an array counts as not given');
});

test('parsePaoMonths: whole months 1 to 60 (the same limit as the CHECK), blank is not set', () => {
  assert.deepEqual(parsePaoMonths(''), { value: '' });
  assert.deepEqual(parsePaoMonths('6'), { value: '6' });
  assert.deepEqual(parsePaoMonths('60'), { value: '60' });
  for (const bad of ['0', '61', '-1', '1.5', '6m', 'abc', '007x', '100']) assert.match(parsePaoMonths(bad).error, /1 to 60/, bad);
  assert.equal(PAO_MAX, 60);
  assert.ok(PAO_CHOICES.every((m) => m >= 1 && m <= PAO_MAX));
});

test('addMonths: end of month moves to the last day; leap years; crossing a year', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-10-12', 6), '2027-04-12');
  assert.equal(addMonths('2026-12-31', 12), '2027-12-31');
  assert.equal(addMonths('2026-11-30', 3), '2027-02-28');
  assert.equal(addMonths('2026-03-15', 60), '2031-03-15');
});

test('describePao: date and months, only a date, only months, nothing; and whether the end date has passed (in words, no safety claim)', () => {
  assert.equal(describePao({ openedOn: '2026-10-12', paoMonths: 12 }, today).text, 'Opened 12 Oct 2026 · use within 12 months · ends 12 Oct 2027');
  assert.equal(describePao({ openedOn: '2026-10-12', paoMonths: 12 }, today).passed, false);
  const past = describePao({ openedOn: '2025-03-01', paoMonths: 6 }, today);
  assert.equal(past.text, 'Opened 1 Mar 2025 · use within 6 months · end date was 1 Sep 2025');
  assert.equal(past.passed, true);
  assert.equal(past.alert, 'The date on the pack has passed. Check the pack.');
  assert.equal(past.soon, null);
  assert.doesNotMatch(JSON.stringify(past), /safe|unsafe|expired|spoil|harm/i);
  assert.deepEqual(describePao({ openedOn: '2026-10-12', paoMonths: null }, today), { text: 'Opened 12 Oct 2026', passed: false });
  assert.ok(!describePao({ openedOn: '2026-10-12', paoMonths: 12 }, today).alert);
  assert.deepEqual(describePao({ openedOn: null, paoMonths: 1 }, today), { text: 'use within 1 month of opening', passed: false });
  assert.equal(describePao({ openedOn: null, paoMonths: null }, today), null);
  assert.equal(describePao({ openedOn: 'junk', paoMonths: 999 }, today), null, 'bad stored values are ignored');
  assert.equal(describePao({ openedOn: '2026-06-02', paoMonths: 6 }, today).passed, false, 'on the end date itself it has not passed yet');
  assert.equal(describePao({ openedOn: '2026-06-01', paoMonths: 6 }, today).passed, true, 'the day after it has');
});

test('ends soon: from today up to 30 days before the end date, and not before or after; same wording rules (no safe/unsafe)', () => {
  const at = (ends) => describePao({ openedOn: addMonths(ends, -6), paoMonths: 6 }, today);
  assert.equal(at('2026-12-02').soon, 'Ends soon · 2 Dec 2026', 'the end date is today');
  assert.equal(at('2027-01-01').soon, 'Ends soon · 1 Jan 2027', '30 days left');
  assert.equal(at('2027-01-02').soon, null, '31 days left');
  assert.equal(at('2026-12-01').soon, null, 'yesterday: passed, not soon');
  assert.equal(at('2026-12-01').alert, 'The date on the pack has passed. Check the pack.');
  assert.equal(at('2027-01-01').short, 'Ends soon · 1 Jan 2027');
  assert.equal(at('2026-12-01').short, 'The date has passed');
  assert.equal(at('2027-06-01').short, null);
  assert.doesNotMatch(JSON.stringify(at('2027-01-01')), /safe|unsafe|expired|spoil|harm/i);
  assert.ok(!describePao({ openedOn: '2026-10-12', paoMonths: null }, today).soon, 'no months, no end date');
});
