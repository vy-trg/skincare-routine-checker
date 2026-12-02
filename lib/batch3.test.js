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
  assert.equal(items[items.length - 1], 'parfum/fragrance', 'the trailing batch code is stripped from the last item');
});

// ---- the five real labels: exactly which actives must be found (in label order) ----
const FIXTURES = [
  ['CeraVe SA Smoothing Cleanser', labels.ceraveSa, ['glycerin', 'niacinamide', 'gluconolactone', 'ceramides', 'salicylic-acid', 'cholesterol']], // its "Hydrolyzed Hyaluronic Acid" is a form the source does not cover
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
    'Hydroxypropyltrimonium Hyaluronate', 'Hydrolyzed Hyaluronic Acid', 'Hydrolyzed Sodium Hyaluronate', 'Sodium Hyaluronate Crosspolymer', 'Sodium Acetylated Hyaluronate', 'Panax Ginseng Root Water', 'Panax Ginseng Callus Culture Extract', 'Panax Ginseng Berry Extract', 'Menthol'];
  for (const name of none) assert.deepEqual(ids(`Aqua, ${name}, Glycerin`), ['glycerin'], name);
});

test('hyaluronic acid: only the forms the independent review covers match (hyaluronic acid, sodium hyaluronate)', () => {
  const hya = actives.find((a) => a.id === 'hyaluronic-acid');
  assert.equal(hya.sourceUrl, 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12026949/', 'academic review, no commercial ties; replaced the Givaudan-authored article');
  for (const form of ['Hyaluronic Acid', 'Sodium Hyaluronate']) {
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
  assert.match(text('adenosine'), /^A review says that activating adenosine receptors in skin may decrease /, 'attributed to the review, and "may"');
  assert.match(text('panax-ginseng'), /^A review of in vitro and in vivo studies describes ginseng root extract as used as an ingredient in cosmetics\.$/);
  assert.doesNotMatch(text('panax-ginseng'), /anti-?(skin )?ag|whiten|wrinkle/i, 'no effect is restated as our own claim');
  assert.match(text('piroctone-olamine'), /scalp shampoos/);
  assert.match(text('pomegranate'), /only a few of those effects have been confirmed in people/);
  assert.match(text('chamomile'), /^DermNet describes chamomile as an allergen/);
  assert.match(text('cholesterol'), /in mice and in aged skin, after the barrier had been disrupted/);
});

test('the adenosine family is named for what it is (Nucleoside), not for a marketing claim', () => {
  const { categoryLabel } = require('../public/analyse-helpers');
  assert.equal(actives.find((a) => a.id === 'adenosine').category, 'nucleoside');
  assert.equal(categoryLabel('nucleoside'), 'Nucleoside');
  assert.equal(actives.some((a) => /anti-?ag/i.test(a.category)), false);
});
