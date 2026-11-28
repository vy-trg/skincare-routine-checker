const test = require('node:test');
const assert = require('node:assert/strict');
const { TIMINGS, LABELS, NO_TIME_NOTE, timingOf, suggestTiming, suggestTimingForIngredients } = require('./timing');
const realActives = require('../data/actives.json');

const active = (id, timing, extra = {}) => ({ id, name: id.toUpperCase(), timing, ...extra });
const night = (id) => active(id, 'evening', { timingReason: `${id} reason.`, timingSourceUrl: 'https://dermnetnz.org/topics/x' });
const day = (id) => active(id, 'morning', { timingReason: `${id} reason.`, timingSourceUrl: 'https://www.aad.org/y' });

test('labels: "either" is never shown as "Either"; it is "No Set Time" with a note about our sources', () => {
  assert.deepEqual(LABELS, { morning: 'Suggested: Morning', evening: 'Suggested: Evening', either: 'No Set Time' });
  assert.ok(!Object.values(LABELS).includes('Either'));
  assert.ok(!Object.values(LABELS).some((l) => /only/i.test(l)), 'a timing is a suggestion, never "only"');
  assert.equal(NO_TIME_NOTE, 'None of our sources give a time of day for these actives.');
  assert.deepEqual(TIMINGS, ['morning', 'evening', 'either']);
});

test('timingOf: a missing or unknown value counts as "either"', () => {
  assert.equal(timingOf(active('a', 'evening')), 'evening');
  for (const bad of [undefined, null, {}, { timing: 'night' }, { timing: 5 }]) assert.equal(timingOf(bad), 'either');
});

test('suggestTiming: no actives, or none with a time, is "No Set Time" with the note and no reasons', () => {
  for (const input of [[], [active('a', 'either')], [active('a')], undefined, null, 'x', [null, 5]]) {
    const result = suggestTiming(input);
    assert.equal(result.timing, 'either');
    assert.equal(result.label, 'No Set Time');
    assert.equal(result.note, NO_TIME_NOTE);
    assert.deepEqual(result.reasons, []);
  }
});

test('suggestTiming: one evening-only active makes the product evening, with the reason and the source name', () => {
  const result = suggestTiming([active('niacinamide', 'either'), night('retinol')]);
  assert.equal(result.timing, 'evening');
  assert.equal(result.label, 'Suggested: Evening');
  assert.deepEqual(result.reasons, [{ id: 'retinol', name: 'RETINOL', timing: 'evening', reason: 'retinol reason.', sourceUrl: 'https://dermnetnz.org/topics/x', sourceName: 'DermNet' }]);
  assert.equal('note' in result, false);
});

test('suggestTiming: evening wins over morning, and the morning active is named, not hidden', () => {
  const result = suggestTiming([day('a'), night('b'), night('c')]);
  assert.equal(result.timing, 'evening');
  assert.deepEqual(result.reasons.map((r) => r.id), ['b', 'c']);
  assert.deepEqual(result.alsoMorning, ['A']);
});

test('suggestTiming: with only morning-only actives the product is morning', () => {
  const result = suggestTiming([day('a'), active('b', 'either')]);
  assert.equal(result.timing, 'morning');
  assert.equal(result.label, 'Suggested: Morning');
  assert.deepEqual(result.reasons.map((r) => r.id), ['a']);
  assert.deepEqual(result.alsoMorning, []);
});

test('suggestTiming: the order of the actives does not change the answer, and the input is not changed', () => {
  const list = [day('a'), night('b'), active('c', 'either')];
  const copy = JSON.parse(JSON.stringify(list));
  assert.equal(suggestTiming(list).timing, suggestTiming([...list].reverse()).timing);
  assert.deepEqual(list, copy);
});

test('suggestTimingForIngredients: works from the raw ingredient list with the real data', () => {
  assert.equal(suggestTimingForIngredients('Aqua, Adapalene, Glycerin', realActives).timing, 'evening');
  // DermNet's retinoid page names adapalene, not retinol or retinal, so those have no set time
  assert.equal(suggestTimingForIngredients('Aqua, Retinol', realActives).timing, 'either');
  assert.equal(suggestTimingForIngredients('Aqua, Retinal', realActives).timing, 'either');
  assert.equal(suggestTimingForIngredients('Aqua, Glycolic Acid', realActives).reasons[0].sourceName, 'DermNet');
  const none = suggestTimingForIngredients('Aqua, Niacinamide, Sodium Hyaluronate', realActives);
  assert.equal(none.timing, 'either');
  assert.equal(none.note, NO_TIME_NOTE);
  assert.equal(suggestTimingForIngredients('', realActives).timing, 'either');
});
