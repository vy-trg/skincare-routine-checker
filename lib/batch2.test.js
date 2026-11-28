// The twelve actives added in PR D batch 2 (sourced from DermNet and PMC pages), their families and wording. No database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { findActives } = require('./ingredients');
const { analyzeRequest } = require('./analyze');
const { categoryLabel } = require('../public/analyse-helpers');
const actives = require('../data/actives.json');

const ids = (text) => findActives(text, actives).map((a) => a.id);
const byId = Object.fromEntries(actives.map((a) => [a.id, a]));
const BATCH2 = ['glycerin', 'petrolatum', 'titanium-dioxide', 'shea-butter', 'aloe-vera', 'oatmeal', 'green-tea', 'resveratrol', 'tea-tree-oil', 'madecassoside', 'copper-tripeptide-1', 'bakuchiol'];

test('a Lipikar-style body balm label (written from memory, not a pasted original) finds glycerin and shea butter', () => {
  const label = 'Aqua / Water, Glycerin, Dimethicone, Butyrospermum Parkii (Shea) Butter, Niacinamide, Cetearyl Alcohol, Phenoxyethanol';
  assert.deepEqual(ids(label), ['glycerin', 'shea-butter', 'niacinamide']);
  assert.deepEqual(ids('Aqua, Butyrospermum Parkii Butter, Glycerin'), ['shea-butter', 'glycerin'], 'the spelling Vy asked for');
});

test('every batch 2 active is found by its INCI spellings, with brackets such as "(Shea)" ignored', () => {
  assert.deepEqual(ids('Camellia Sinensis Leaf Extract, Melaleuca Alternifolia (Tea Tree) Leaf Oil'), ['green-tea', 'tea-tree-oil']);
  assert.deepEqual(ids('Avena Sativa (Oat) Kernel Flour, Colloidal Oatmeal'), ['oatmeal']);
  assert.deepEqual(ids('Aloe Barbadensis Leaf Juice, Petrolatum, Titanium Dioxide, Resveratrol, Madecassoside, Bakuchiol, Copper Tripeptide-1').length, 7);
});

test('batch 2 entries: no timing (the sources give none), a priority, an https DermNet or PMC source', () => {
  for (const id of BATCH2) {
    const a = byId[id];
    assert.ok(a, id);
    assert.equal(a.timing, 'either', `${id}: no source gives a time of day`);
    assert.ok([1, 2, 3].includes(a.priority));
    assert.match(a.sourceUrl, /^https:\/\/(dermnetnz\.org|pmc\.ncbi\.nlm\.nih\.gov)\//);
  }
});

test('the two new families use the existing blue tone and have readable labels', () => {
  assert.equal(byId['copper-tripeptide-1'].category, 'peptide');
  assert.equal(byId.bakuchiol.category, 'plant-extract');
  assert.equal(categoryLabel('peptide'), 'Peptide');
  assert.equal(categoryLabel('plant-extract'), 'Plant Extract');
});

test('summaries say what the source says: sources that are lab or review findings say so; no marketing words', () => {
  for (const id of BATCH2) assert.doesNotMatch(byId[id].summary, /\b(boost|miracle|powerful|anti-ageing|anti-aging|repair|glow|youthful|brighten)/i, id);
  assert.match(byId.bakuchiol.summary, /^A lab study/);
  assert.match(byId.madecassoside.summary, /^A lab study on skin cells/);
});

test('the result list: glycerin (priority 1) comes before a priority 3 active, whatever the label order', () => {
  const r = analyzeRequest({ text: 'Aqua, Bakuchiol, Glycerin' }).body;
  assert.deepEqual(r.actives.map((a) => a.id), ['glycerin', 'bakuchiol']);
});
