// The six actives added in PR D batch 1, the priority sort and the wording rules. No database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { findActives } = require('./ingredients');
const { analyzeRequest, byPriority } = require('./analyze');
const { suggestTimingForIngredients } = require('./timing');
const actives = require('../data/actives.json');
const lookalikes = require('../data/lookalikes.json');

const ids = (text) => findActives(text, actives).map((a) => a.id);
const byId = Object.fromEntries(actives.map((a) => [a.id, a]));

test('"Capryloyl Salicylic Acid" is LHA, not salicylic acid, in a comma list and in a run-on label', () => {
  assert.deepEqual(ids('Aqua, Capryloyl Salicylic Acid, Propanediol'), ['capryloyl-salicylic-acid']);
  assert.deepEqual(ids('AQUA. PROPANEDIOL. CAPRYLOYL SALICYLIC ACID XANTHAN GUM CARBOMER PHENOXYETHANOL'), ['capryloyl-salicylic-acid']);
  assert.deepEqual(ids('Salicylic Acid, Capryloyl Salicylic Acid'), ['salicylic-acid', 'capryloyl-salicylic-acid']);
  assert.ok(!lookalikes.some((name) => /capryloyl salicylic acid/i.test(name)), 'it is a real active now, not a lookalike');
});

test('the six new actives are found by their INCI spellings', () => {
  assert.deepEqual(ids('Caffeine'), ['caffeine']);
  assert.deepEqual(ids('Panthenol, Dexpanthenol'), ['panthenol']);
  assert.deepEqual(ids('Ceramide NP, Ceramide NS, Ceramide EOS'), ['ceramides']);
  assert.deepEqual(ids('Centella Asiatica Extract'), ['centella-asiatica']);
  assert.deepEqual(ids('Zinc Oxide'), ['zinc-oxide']);
  assert.deepEqual(ids('Zinc Oxide (nano), Titanium Dioxide'), ['zinc-oxide', 'titanium-dioxide']);
});

test('wording rules: panthenol is about wound healing (not a moisturiser), centella is neutral, zinc oxide is a mineral sunscreen filter', () => {
  assert.match(byId.panthenol.summary, /wound healing/);
  assert.doesNotMatch(byId.panthenol.summary, /moisturi[sz]/i);
  assert.equal(byId['centella-asiatica'].summary, 'A plant extract, also called gotu kola, studied mainly for wound healing.');
  assert.doesNotMatch(byId['centella-asiatica'].summary, /celebrated/i);
  assert.equal(byId['zinc-oxide'].summary, 'A mineral sunscreen filter.');
  assert.equal(byId['zinc-oxide'].timing, 'either');
  assert.equal(suggestTimingForIngredients('Aqua, Zinc Oxide', actives).label, 'No Set Time');
});

test('families: Soothing and Sunscreen Filter use the existing blue tone, nothing else is new', () => {
  const { categoryLabel } = require('../public/analyse-helpers');
  assert.equal(byId['centella-asiatica'].category, 'soothing');
  assert.equal(byId['zinc-oxide'].category, 'sunscreen-filter');
  assert.equal(categoryLabel('soothing'), 'Soothing');
  assert.equal(categoryLabel('sunscreen-filter'), 'Sunscreen Filter');
  assert.equal(byId['capryloyl-salicylic-acid'].category, 'bha');
});

test('priority: every active has 1, 2 or 3, and the approved common ones are level 1', () => {
  for (const a of actives) assert.ok([1, 2, 3].includes(a.priority), `${a.id}: priority ${a.priority}`);
  for (const id of ['niacinamide', 'hyaluronic-acid', 'retinol', 'salicylic-acid', 'glycolic-acid', 'l-ascorbic-acid', 'tocopherol']) assert.equal(byId[id].priority, 1, id);
  for (const id of ['caffeine', 'panthenol', 'ceramides', 'zinc-oxide']) assert.equal(byId[id].priority, 2, id);
  for (const id of ['centella-asiatica', 'capryloyl-salicylic-acid', 'kojic-acid']) assert.equal(byId[id].priority, 3, id);
});

test('results are sorted by priority, ties keep their order on the label, and a missing priority counts as 3', () => {
  const body = analyzeRequest({ text: 'Centella Asiatica Extract, Caffeine, Niacinamide, Zinc Oxide, Retinol' }).body;
  assert.deepEqual(body.actives.map((a) => a.id), ['niacinamide', 'retinol', 'caffeine', 'zinc-oxide', 'centella-asiatica']);
  assert.deepEqual(byPriority([{ id: 'x' }, { id: 'y', priority: 1 }, { id: 'z', priority: 3 }]).map((a) => a.id), ['y', 'x', 'z']);
  // the marks on "Your List" still follow the text, not the priority
  assert.deepEqual(body.spans.map((s) => s.id), ['centella-asiatica', 'caffeine', 'niacinamide', 'zinc-oxide', 'retinol']);
});
