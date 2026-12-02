// Batch 5: 22 actives from four independent reviews that were opened (a peptide review, a plant-oil review, a
// Houttuynia review, a licorice review). No database, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const actives = require('../data/actives.json');
const { findActives } = require('./ingredients');

const ids = (text) => findActives(text, actives).map((a) => a.id);
const byId = Object.fromEntries(actives.map((a) => [a.id, a]));

const PEP = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11762834/';
const OIL = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5796020/';
const CASES = {
  'palmitoyl-pentapeptide-4': ['Palmitoyl Pentapeptide-4', PEP], 'palmitoyl-tripeptide-1': ['Palmitoyl Tripeptide-1', PEP],
  'palmitoyl-tetrapeptide-7': ['Palmitoyl Tetrapeptide-7', PEP], 'acetyl-hexapeptide-8': ['Acetyl Hexapeptide-8', PEP],
  'palmitoyl-tripeptide-5': ['Palmitoyl Tripeptide-5', PEP], 'palmitoyl-hexapeptide-12': ['Palmitoyl Hexapeptide-12', PEP],
  'tripeptide-10-citrulline': ['Tripeptide-10 Citrulline', PEP], 'acetyl-tetrapeptide-9': ['Acetyl Tetrapeptide-9', PEP],
  'tetrapeptide-30': ['Tetrapeptide-30', PEP], 'pentapeptide-18': ['Pentapeptide-18', PEP],
  'sunflower-seed-oil': ['Helianthus Annuus (Sunflower) Seed Oil', OIL], 'coconut-oil': ['Cocos Nucifera (Coconut) Oil', OIL],
  'jojoba-oil': ['Simmondsia Chinensis (Jojoba) Seed Oil', OIL], 'argan-oil': ['Argania Spinosa Kernel Oil', OIL],
  'olive-oil': ['Olea Europaea (Olive) Fruit Oil', OIL], 'rose-hip-oil': ['Rosa Canina Seed Oil', OIL],
  'avocado-oil': ['Persea Gratissima (Avocado) Oil', OIL], 'sweet-almond-oil': ['Prunus Amygdalus Dulcis (Sweet Almond) Oil', OIL],
  'safflower-seed-oil': ['Carthamus Tinctorius (Safflower) Seed Oil', OIL], 'borage-seed-oil': ['Borago Officinalis Seed Oil', OIL],
  'houttuynia-cordata': ['Houttuynia Cordata Extract', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7127360/'],
  'licorice-root-extract': ['Glycyrrhiza Glabra (Licorice) Root Extract', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8703329/'],
};

test('batch 5: each active is found by its INCI spelling (brackets ignored) and points at the review that was opened', () => {
  for (const [id, [inci, url]] of Object.entries(CASES)) {
    assert.deepEqual(ids(`Aqua, ${inci}`), [id], inci);
    assert.equal(byId[id].sourceUrl, url, id);
    assert.equal(byId[id].timing, 'either', `${id}: no time of day is stated by the source`);
    assert.equal(byId[id].timingSourceUrl, undefined);
  }
  assert.equal(Object.keys(CASES).length, 22);
});

test('batch 5: forms the reviews do not name stay unrecognised (no fuzzy matching)', () => {
  for (const unnamed of ['Hydrogenated Coconut Oil', 'Coconut Oil Glycerides', 'Cocos Nucifera Fruit Extract', 'Rosa Canina Fruit Oil', 'Glycyrrhiza Uralensis Root Extract', 'Dipotassium Glycyrrhizate', 'Artemisia Princeps Extract', 'Sodium DNA', 'Polyglutamic Acid', 'Ectoin', 'Palmitoyl Tripeptide-38', 'Acetyl Tetrapeptide-5']) {
    assert.deepEqual(ids(`Aqua, ${unnamed}`), [], unnamed);
  }
});

test('batch 5: peptide summaries say what the review says and carry its limitation; oils say "review of plant oils"', () => {
  for (const [id, [, url]] of Object.entries(CASES)) {
    const summary = byId[id].summary;
    if (url === PEP) assert.match(summary, /^A review of cosmetic peptides lists .* poor permeability limits how well cosmetic peptides work\.$/, id);
    if (url === OIL) assert.match(summary, /^A review of plant oils applied to skin /, id);
    assert.doesNotMatch(summary, /\b(anti-aging|rejuvenat|cure|treats|heals|safe for)\b/i, `${id}: no claim beyond the source`);
  }
});

test('batch 5: a real-looking serum label finds the new actives next to the old ones, in label order', () => {
  const label = 'Water, Glycerin, Niacinamide, Houttuynia Cordata Extract, Palmitoyl Tripeptide-1, Palmitoyl Tetrapeptide-7, Acetyl Hexapeptide-8, Helianthus Annuus Seed Oil, Phenoxyethanol';
  assert.deepEqual(ids(label), ['glycerin', 'niacinamide', 'houttuynia-cordata', 'palmitoyl-tripeptide-1', 'palmitoyl-tetrapeptide-7', 'acetyl-hexapeptide-8', 'sunflower-seed-oil']);
});
