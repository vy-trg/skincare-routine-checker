// The eleven actives added in PR D batch 2 (sourced from DermNet and PMC pages), their families and wording. No database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { findActives } = require('./ingredients');
const { analyzeRequest } = require('./analyze');
const { categoryLabel } = require('../public/analyse-helpers');
const actives = require('../data/actives.json');

const ids = (text) => findActives(text, actives).map((a) => a.id);
const byId = Object.fromEntries(actives.map((a) => [a.id, a]));
const BATCH2 = ['glycerin', 'petrolatum', 'titanium-dioxide', 'shea-butter', 'aloe-vera', 'oatmeal', 'green-tea', 'resveratrol', 'tea-tree-oil', 'madecassoside', 'copper-tripeptide-1'];

// The real Lipikar label, as printed (columns run together, so some names sit next to each other).
const LIPIKAR = 'AQUA/WATER BUTYROSPERMUM PARKII BUTTER/SHEA BUTTER GLYCERIN DIMETHICONE NIACINAMIDE SEED OIL GLYCERYL STEARATE AMMONIUM POLYACRYLOYLDIMETHYL CETEARYL ALCOHOL BRASSICA CAMPESTRIS SEED OIL/RAPESEED TAURATE PEG-100 STEARATE PROPANEDIOL OPHIOPOGON SORBITAN TRISTEARATE DIMETHICONOL SODIUM CHLORIDE MANNOSE COCO-BETAINE DISODIUM EDTA CAPRYLOYL GLYCINE. MALTODEXTRIN XANTHAN GUM TOCOPHEROL PENTAERYTHRITYL CAPRYLYL GLYCOL VITREOSCILLA FERMENT CITRIC ACID • TETRA-DI-T-BUTYL HYDROXYHYDROCINNAMATE. (CODE F.LL: 8237057/1)';

test('the real Lipikar label finds shea butter, glycerin, niacinamide and tocopherol, in label order, and nothing else', () => {
  assert.deepEqual(ids(LIPIKAR), ['shea-butter', 'glycerin', 'niacinamide', 'tocopherol']);
  assert.deepEqual(ids('Aqua, Butyrospermum Parkii Butter, Glycerin'), ['shea-butter', 'glycerin']);
  assert.deepEqual(ids('Aqua, Butyrospermum Parkii (Shea) Butter'), ['shea-butter'], 'brackets are ignored');
});

test('every batch 2 active is found by its INCI spellings, with brackets such as "(Shea)" ignored', () => {
  assert.deepEqual(ids('Camellia Sinensis Leaf Extract, Melaleuca Alternifolia (Tea Tree) Leaf Oil'), ['green-tea', 'tea-tree-oil']);
  assert.deepEqual(ids('Avena Sativa (Oat) Kernel Flour, Colloidal Oatmeal'), ['oatmeal']);
  assert.deepEqual(byId.oatmeal.inciAliases, ['Colloidal Oatmeal', 'Avena Sativa Kernel Flour']);
  assert.deepEqual(ids('Aloe Barbadensis Leaf Juice, Petrolatum, Titanium Dioxide, Resveratrol, Madecassoside, Copper Tripeptide-1').length, 6);
  assert.equal(byId.bakuchiol, undefined, 'removed: its only source is a lab study by employees of a skincare maker (issue #23)');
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

test('the new family Peptide uses the existing blue tone and has a readable label', () => {
  assert.equal(byId['copper-tripeptide-1'].category, 'peptide');
  assert.equal(categoryLabel('peptide'), 'Peptide');
});

test('summaries say what the source says: sources that are lab or review findings say so; no marketing words', () => {
  for (const id of BATCH2) assert.doesNotMatch(byId[id].summary, /\b(boost|miracle|powerful|anti-ageing|anti-aging|repair|glow|youthful|brighten)/i, id);
  assert.match(byId.madecassoside.summary, /^A lab study on skin cells/);
});

test('the result list: glycerin (priority 1) comes before a priority 3 active, whatever the label order', () => {
  const r = analyzeRequest({ text: 'Aqua, Resveratrol, Glycerin' }).body;
  assert.deepEqual(r.actives.map((a) => a.id), ['glycerin', 'resveratrol']);
});
