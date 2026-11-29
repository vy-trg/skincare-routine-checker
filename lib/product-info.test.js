const test = require('node:test');
const assert = require('node:assert/strict');
const { describeProduct, NO_ACTIVES_NOTE, KINDS } = require('./product-info');
const actives = require('../data/actives.json');

test('a product with glycolic acid: Suggested: Evening, with our description first and the source after it', () => {
  const info = describeProduct('Aqua, Glycolic Acid, Glycerin');
  assert.equal(info.timing.label, 'Suggested: Evening');
  assert.equal(info.timing.note, null);
  assert.equal(info.timing.suggestions.length, 1);
  assert.equal(info.timing.suggestions[0].text,
    'Has glycolic acid, an AHA (a type of exfoliant). DermNet says leave-on alpha hydroxy acid products should be applied at night, twice daily if needed.');
  assert.equal(info.timing.suggestions[0].sourceName, 'DermNet');
  assert.match(info.timing.suggestions[0].sourceUrl, /^https:\/\/dermnetnz\.org\//);
});

test('adapalene is described as a retinoid; two evening actives give two reasons', () => {
  const one = describeProduct('Adapalene');
  assert.match(one.timing.suggestions[0].text, /^Has adapalene, a retinoid \(a vitamin A-related ingredient\)\. DermNet describes/);
  assert.equal(describeProduct('Glycolic Acid, Adapalene').timing.suggestions.length, 2, 'different words and source: two lines');
});

test('"What\'s Inside?": every known active with the home page sentence and its source name', () => {
  const info = describeProduct('Aqua, Niacinamide, Sodium Hyaluronate');
  assert.deepEqual(info.actives.map((a) => a.id), ['niacinamide', 'hyaluronic-acid']);
  const niacinamide = actives.find((a) => a.id === 'niacinamide');
  assert.equal(info.actives[0].summary, niacinamide.summary);
  assert.ok(info.actives[0].sourceName.length > 0);
  assert.equal(info.mainCategory, niacinamide.category);
});

test('known actives but no source gives a time: No Set Time with the sources note', () => {
  const info = describeProduct('Aqua, Niacinamide');
  assert.equal(info.timing.label, 'No Set Time');
  assert.equal(info.timing.note, 'None of our sources give a time of day for these actives.');
  assert.deepEqual(info.timing.suggestions, []);
});

test('no known actives: No Set Time, the "not enough" note, no actives, no main category', () => {
  for (const raw of ['Aqua, Cetyl Alcohol', '', undefined, null, 5]) {
    const info = describeProduct(raw);
    assert.equal(info.timing.label, 'No Set Time');
    assert.equal(info.timing.note, NO_ACTIVES_NOTE);
    assert.deepEqual(info.actives, []);
    assert.equal(info.mainCategory, null);
  }
  assert.equal(NO_ACTIVES_NOTE, "We don't know enough about this product to suggest a time.");
});

test('wording: never "must", "only" or "Either"; kinds exist only for exfoliant and retinoid families', () => {
  for (const raw of ['Glycolic Acid', 'Adapalene', 'Lactic Acid']) {
    const info = describeProduct(raw);
    assert.doesNotMatch(JSON.stringify(info), /\bmust\b|only|Either/);
  }
  assert.deepEqual(Object.keys(KINDS).sort(), ['aha', 'bha', 'pha', 'retinoid']);
});

test('reasons with the same words and source are one line: "Has lactic acid and glycolic acid, AHAs (a type of exfoliant). ..."', () => {
  const lines = describeProduct('Aqua, Lactic Acid, Glycolic Acid').timing.suggestions;
  assert.equal(lines.length, 1);
  assert.equal(lines[0].text, 'Has lactic acid and glycolic acid, AHAs (a type of exfoliant). DermNet says leave-on alpha hydroxy acid products should be applied at night, twice daily if needed.');
  assert.equal(lines[0].sourceName, 'DermNet');
  // three in one group: commas and "and"
  const { suggestionLines } = require('./product-info');
  const reason = { reason: 'R.', sourceUrl: 'https://dermnetnz.org/x', sourceName: 'DermNet' };
  const byId = new Map([['a', { name: 'Alpha acid', category: 'aha' }], ['b', { name: 'Beta acid', category: 'aha' }], ['c', { name: 'Gamma acid', category: 'aha' }]]);
  assert.equal(suggestionLines([{ id: 'a', ...reason }, { id: 'b', ...reason }, { id: 'c', ...reason }], byId)[0].text, 'Has alpha acid, beta acid and gamma acid, AHAs (a type of exfoliant). R.');
});

test('a merged line from mixed families names the actives without a family description', () => {
  const { suggestionLines } = require('./product-info');
  const reason = { reason: 'R.', sourceUrl: 'https://dermnetnz.org/x', sourceName: 'DermNet' };
  const byId = new Map([['a', { name: 'Alpha acid', category: 'aha' }], ['b', { name: 'Adapalene', category: 'retinoid' }]]);
  assert.equal(suggestionLines([{ id: 'a', ...reason }, { id: 'b', ...reason }], byId)[0].text, 'Has alpha acid and adapalene. R.');
  assert.equal(suggestionLines([], byId).length, 0);
});

test('product info: two time-of-day sources from one publisher are labelled by page, the same page is labelled plainly', () => {
  const { describeProduct } = require('./product-info');
  const info = describeProduct('Aqua, Glycolic Acid, Adapalene');
  const urls = info.timing.suggestions.map((s) => s.sourceUrl);
  assert.equal(new Set(urls).size, 2, 'two different DermNet pages');
  assert.deepEqual(info.timing.suggestions.map((s) => s.sourceLabel).sort(), ['DermNet (Alpha hydroxy acid facial treatments)', 'DermNet (Topical retinoids)']);
  const one = describeProduct('Aqua, Adapalene');
  assert.equal(one.timing.suggestions[0].sourceLabel, 'DermNet');
});
