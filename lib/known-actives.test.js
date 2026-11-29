const test = require('node:test');
const assert = require('node:assert/strict');
const { knownActivesList } = require('./known-actives');
const actives = require('../data/actives.json');
const { analyzeRequest } = require('./analyze');

test('known actives: A-Z by display name, ignoring case', () => {
  const list = knownActivesList([
    { id: 'b', name: 'beta', category: 'x', inciAliases: ['b'], summary: 's' },
    { id: 'c', name: 'Copper', category: 'x', inciAliases: ['c'] },
    { id: 'a', name: 'Alpha', category: 'x', inciAliases: ['a'] },
    { id: 'z', name: 'zinc', category: 'x', inciAliases: ['z'] },
  ]);
  assert.deepEqual(list.map((a) => a.id), ['a', 'b', 'c', 'z']);
  assert.deepEqual(Object.keys(list[0]).sort(), ['category', 'id', 'inciAliases', 'name', 'sourceLabel', 'sourceName', 'sourceUrl', 'startNote', 'summary', 'timing'], 'only what the page needs');
});

test('known actives: the real list is sorted and nothing is lost; the input is not reordered', () => {
  const before = actives.map((a) => a.id).join();
  const list = knownActivesList(actives);
  assert.equal(list.length, actives.length);
  const names = list.map((a) => a.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())));
  assert.equal(actives.map((a) => a.id).join(), before);
});

test('analysis results keep the priority order, not A-Z', () => {
  const body = analyzeRequest({ text: 'Aqua, Ceramide NP, Tocopherol' }).body;
  const names = body.actives.map((a) => a.name);
  assert.deepEqual(names, ['Tocopherol (vitamin E)', 'Ceramides'], 'priority 1 before priority 2, although C comes before T');
});

test('the home route builds its panel list with knownActivesList', () => {
  assert.match(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'routes', 'auth.js'), 'utf8'), /const knownActives = knownActivesList\(actives\);/);
});

test('known actives: each carries summary, source and a sourced time (or null); search finds an active by an alias', () => {
  const list = knownActivesList(actives);
  for (const a of list) {
    assert.equal(typeof a.summary, 'string');
    assert.ok(a.timing === null || (a.timing.reason && a.timing.sourceUrl.startsWith('https://') && /^Suggested: /.test(a.timing.label)));
  }
  assert.equal(list.filter((a) => a.timing).length, actives.filter((a) => a.timing === 'morning' || a.timing === 'evening').length);
  const { filterActives } = require('../public/analyse-helpers');
  assert.ok(filterActives(list, 'vitamin C').some((a) => a.id === 'l-ascorbic-acid'));
  assert.ok(filterActives(list, 'L-Ascorbic Acid').some((a) => a.id === 'l-ascorbic-acid'));
  const aliasOnly = list.find((a) => a.inciAliases.some((x) => !a.name.toLowerCase().includes(x.toLowerCase())));
  const alias = aliasOnly.inciAliases.find((x) => !aliasOnly.name.toLowerCase().includes(x.toLowerCase()));
  assert.ok(filterActives(list, alias).some((a) => a.id === aliasOnly.id), 'alias "' + alias + '" finds ' + aliasOnly.id);
});

test('known actives: one source link when the time of day comes from the same page; a label per page otherwise', () => {
  const adapalene = knownActivesList(actives).find((a) => a.id === 'adapalene');
  assert.equal(adapalene.timing.ownLink, false, 'same page as the sentence: shown once');
  assert.equal(adapalene.sourceLabel, 'DermNet');
  const [a, b] = knownActivesList([
    { id: 'x', name: 'X', category: 'c', inciAliases: ['x'], summary: 's', sourceUrl: 'https://dermnetnz.org/topics/urea', timing: 'evening', timingReason: 'r', timingSourceUrl: 'https://dermnetnz.org/topics/topical-retinoids' },
    { id: 'y', name: 'Y', category: 'c', inciAliases: ['y'], summary: 's', sourceUrl: 'https://dermnetnz.org/topics/urea' },
  ]);
  assert.equal(a.timing.ownLink, true);
  assert.equal(a.sourceLabel, 'DermNet (Urea)');
  assert.equal(a.timing.sourceLabel, 'DermNet (Topical retinoids)');
  assert.equal(b.timing, null);
});
