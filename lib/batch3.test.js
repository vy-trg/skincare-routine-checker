// Batch 3: the bullet separator, and five real labels used as fixtures. No database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseIngredients, findActives } = require('./ingredients');
const actives = require('../data/actives.json');
const labels = require('./batch3-labels');

const ids = (text) => findActives(text, actives).map((a) => a.id);

test('a bullet "•" or "·" separates ingredients, like a comma', () => {
  assert.deepEqual(parseIngredients('Aqua • Glycerin · Niacinamide, Zinc PCA'), ['aqua', 'glycerin', 'niacinamide', 'zinc pca']);
  assert.deepEqual(parseIngredients('Aqua•Glycerin·Niacinamide'), ['aqua', 'glycerin', 'niacinamide']);
  assert.deepEqual(parseIngredients('• Aqua •'), ['aqua']);
});

test('the real Effaclar Duo+M label (bullets) splits into its 35 items, the first and last as printed', () => {
  const items = parseIngredients(labels.effaclarDuoM);
  assert.equal(items.length, 35);
  assert.equal(items[0], 'aqua / water / eau');
  assert.equal(items[9], 'punica granatum pericarp extract');
  assert.equal(items[items.length - 2], 'piroctone olamine');
  assert.equal(items[items.length - 1], 'parfum/fragrance. n70027100/1');
});

// ---- the five real labels: exactly which actives must be found (in label order) ----
const FIXTURES = [
  ['CeraVe SA Smoothing Cleanser', labels.ceraveSa, ['glycerin', 'niacinamide', 'gluconolactone', 'ceramides', 'salicylic-acid', 'cholesterol', 'hyaluronic-acid']],
  ['La Roche-Posay Effaclar Duo+M', labels.effaclarDuoM, ['glycerin', 'niacinamide', 'pomegranate', 'capryloyl-salicylic-acid', 'salicylic-acid', 'piroctone-olamine']],
  ['Medicube Zero Pore One Day Serum', labels.medicubeZeroPore, ['gluconolactone', 'glycerin', 'niacinamide', 'salicylic-acid', 'lactic-acid', 'glycolic-acid', 'adenosine', 'hyaluronic-acid', 'centella-asiatica', 'madecassoside']],
  ['The Ordinary Niacinamide 10% + Zinc 1%', labels.ordinaryNiacinamideZinc, ['niacinamide']],
  ['Beauty of Joseon Ginseng Essence Water', labels.bojGinsengEssence, ['glycerin', 'niacinamide', 'panthenol', 'adenosine', 'panax-ginseng', 'hyaluronic-acid']],
];

for (const [name, text, expected] of FIXTURES) {
  test(`real label: ${name} finds exactly ${expected.length} actives`, () => {
    assert.deepEqual(ids(text), expected);
  });
}

test('names on these labels that we have NO acceptable source for are not matched (they are on the needs-a-source list)', () => {
  const none = ['Zinc PCA', 'Allantoin', 'Dipotassium Glycyrrhizate', 'Phytosphingosine', 'Hydroxyethoxyphenyl Butanone', 'Lactobacillus Ferment Lysate', 'Lactobacillus/Panax Ginseng Root Ferment Filtrate',
    'Ceramide AP', 'Ceramide EOP', 'Hydroxypropyltrimonium Hyaluronate', 'Panax Ginseng Root Water', 'Panax Ginseng Callus Culture Extract', 'Panax Ginseng Berry Extract', 'Menthol', 'Squalane'];
  for (const name of none) assert.deepEqual(ids(`Aqua, ${name}, Glycerin`), ['glycerin'], name);
});

test('hyaluronic acid forms the source covers match; the Medicube label counts hyaluronic acid once', () => {
  for (const form of ['Hydrolyzed Hyaluronic Acid', 'Hydrolyzed Sodium Hyaluronate', 'Sodium Hyaluronate Crosspolymer', 'Sodium Acetylated Hyaluronate', 'Sodium Hyaluronate']) {
    assert.deepEqual(ids(`Aqua, ${form}`), ['hyaluronic-acid'], form);
  }
});

test('the sunscreen filters match by their label spellings, and each says only the UV cover its DermNet table gives', () => {
  assert.deepEqual(ids('Aqua, Butyl Methoxydibenzoylmethane, Octocrylene, Homosalate, Ethylhexyl Methoxycinnamate, Benzophenone-3'), ['avobenzone', 'octocrylene', 'homosalate', 'octinoxate', 'oxybenzone']);
  const by = Object.fromEntries(actives.map((a) => [a.id, a]));
  for (const id of ['avobenzone', 'octocrylene', 'homosalate', 'octinoxate', 'oxybenzone']) {
    assert.equal(by[id].category, 'sunscreen-filter');
    assert.equal(by[id].sourceUrl, 'https://dermnetnz.org/topics/topical-sunscreen-agents');
    assert.match(by[id].summary, /^A chemical sunscreen filter that DermNet/);
    assert.doesNotMatch(by[id].summary, /\b(safe|unsafe|harm|toxic|hormone|best|recommend|protects)\b/i, `${id}: no safety opinions`);
  }
});

test('batch 3 entries: one source each, no timing, priority set; wording stays inside the sources', () => {
  const NEW = ['avobenzone', 'octocrylene', 'homosalate', 'octinoxate', 'oxybenzone', 'adenosine', 'cholesterol', 'panax-ginseng', 'pomegranate', 'chamomile', 'bisabolol', 'piroctone-olamine'];
  for (const a of actives.filter((x) => NEW.includes(x.id))) {
    assert.match(a.sourceUrl, /^https:\/\/(dermnetnz\.org|pmc\.ncbi\.nlm\.nih\.gov)\//, a.id);
    assert.equal(a.timing, 'either', `${a.id}: none of these sources gives a time of day`);
    assert.ok([1, 2, 3].includes(a.priority), a.id);
  }
  assert.equal(actives.filter((x) => NEW.includes(x.id)).length, NEW.length);
  const text = (id) => actives.find((x) => x.id === id).summary;
  assert.match(text('adenosine'), /^A review says .* may /, 'a review, and "may": the review is about mechanisms');
  assert.match(text('panax-ginseng'), /^A review of lab and animal studies/);
  assert.match(text('pomegranate'), /only a few of those effects have been confirmed in people/);
  assert.match(text('chamomile'), /^DermNet describes chamomile as an allergen/);
  assert.match(text('cholesterol'), /in mice and in aged skin, after the barrier had been disrupted/);
});
