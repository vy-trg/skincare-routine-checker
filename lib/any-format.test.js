// Reading lists that are not comma-separated: the whole-text scan, merged with the normal split. No database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { findActives, findActiveSpans, readList } = require('./ingredients');
const { analyzeRequest } = require('./analyze');
const realActives = require('../data/actives.json');
const lookalikes = require('../data/lookalikes.json');
const { SCAN_NOTE } = require('../public/analyse-helpers');

const ids = (text, actives = realActives) => findActives(text, actives).map((a) => a.id);

const LABEL =
  'AQUA/WATER CAPRYLYL METHICONE. SODIUM NIACINAMIDE ALCOHOL DENAT. BUTYLENE GLYCOL PROPANEDIOL. HYDROXYETHYLPIPERAZINE ETHANE SULFONIC ACID CAFFEINE. CAPRYLOYL SALICYLIC ACID GLYCOLIC ACID HYDROXYACETOPHENONE MENTHOXYPROPANEDIOL POTASSIUM HYDROXIDE HYALURONATE SODIUM THIOSULFATE TRISODIUM ETHYLENEDIAMINE DISUCCINATE 2-MERCAPTONICOTINOYL GLYCINE TOCOPHERYL ACETATE. AMMONIUM ACRYLOYLDIMETHYLTAURATE/VP COPOLYMER BIOSACCHARIDE GUM-1 POLOXAMER 338 TOCOPHEROL. XANTHAN GUM. PEG-12 DIMETHICONE/PPG-20 CROSSPOLYMER CI 14700/RED 4. CI 17200 / RED 33 CHLORPHENESIN PHENOXYETHANOL PARFUM / FRAGRANCE. (F.I.L. Z70032474/1)';

test('the full label without commas: finds niacinamide, glycolic acid, sodium hyaluronate and tocopherol (plus caffeine and LHA, now known)', () => {
  assert.deepEqual(ids(LABEL), ['niacinamide', 'caffeine', 'capryloyl-salicylic-acid', 'glycolic-acid', 'hyaluronic-acid', 'tocopherol']);
});

test('the full label: the marked spans are exactly the matched names, in text order', () => {
  const spans = findActiveSpans(LABEL, realActives);
  assert.deepEqual(spans.map((s) => LABEL.slice(s.start, s.end)), ['NIACINAMIDE', 'CAFFEINE', 'CAPRYLOYL SALICYLIC ACID', 'GLYCOLIC ACID', 'HYALURONATE SODIUM', 'TOCOPHEROL']);
  assert.deepEqual(spans.map((s) => s.id), ['niacinamide', 'caffeine', 'capryloyl-salicylic-acid', 'glycolic-acid', 'hyaluronic-acid', 'tocopherol']);
});

test('the full label: no plain salicylic acid (Capryloyl Salicylic Acid is its own active, LHA) and no tocopherol from Tocopheryl Acetate', () => {
  assert.ok(!ids(LABEL).includes('salicylic-acid'));
  const withoutTocopherol = LABEL.replace('POLOXAMER 338 TOCOPHEROL.', 'POLOXAMER 338.');
  assert.ok(!ids(withoutTocopherol).includes('tocopherol'), 'TOCOPHERYL ACETATE is a different ingredient');
  assert.deepEqual(ids(withoutTocopherol), ['niacinamide', 'caffeine', 'capryloyl-salicylic-acid', 'glycolic-acid', 'hyaluronic-acid']);
});

test('"Hyaluronate Sodium" (reversed) is sodium hyaluronate, and "Sodium Thiosulfate" next to it breaks nothing', () => {
  assert.deepEqual(ids('Hyaluronate Sodium'), ['hyaluronic-acid']);
  assert.deepEqual(ids('hyaluronate-sodium, aqua'), ['hyaluronic-acid']);
  const spans = findActiveSpans('AQUA. PROPANEDIOL. HYALURONATE SODIUM THIOSULFATE TRISODIUM ETHYLENEDIAMINE DISUCCINATE. XANTHAN GUM. PHENOXYETHANOL', realActives);
  assert.equal(spans.length, 1);
  assert.equal('AQUA. PROPANEDIOL. HYALURONATE SODIUM THIOSULFATE'.slice(spans[0].start, spans[0].end), 'HYALURONATE SODIUM');
});

test('"Sodium Niacinamide" is not an alias: the word "niacinamide" is matched on its own', () => {
  assert.ok(!realActives.some((a) => a.inciAliases.some((x) => /sodium niacinamide/i.test(x))));
  assert.deepEqual(ids('AQUA PROPANEDIOL. SODIUM NIACINAMIDE ALCOHOL DENAT. BUTYLENE GLYCOL PROPANEDIOL. XANTHAN GUM PHENOXYETHANOL'), ['niacinamide']);
});

test('longest match first, never overlapping, and only whole words', () => {
  const text = 'AQUA. SODIUM ASCORBYL PHOSPHATE ASCORBIC ACID PROPANEDIOL XANTHAN GUM CARBOMER PHENOXYETHANOL. TOCOPHERYL ACETATE';
  assert.deepEqual(ids(text), ['sodium-ascorbyl-phosphate', 'l-ascorbic-acid']);
  const spans = findActiveSpans(text, realActives);
  for (let i = 1; i < spans.length; i++) assert.ok(spans[i].start >= spans[i - 1].end);
  assert.deepEqual(ids('AQUA. RETINYL PALMITATE PROPANEDIOL XANTHAN GUM CARBOMER PHENOXYETHANOL RETINOLX'), ['retinyl-palmitate']);
});

test('a longer unknown name containing an active is not the active; a longer KNOWN name is', () => {
  const run = (middle) => `AQUA. PROPANEDIOL. ${middle} XANTHAN GUM CARBOMER PHENOXYETHANOL`;
  assert.deepEqual(ids(run('HYDROLYZED SODIUM HYALURONATE')), [], 'listed in data/lookalikes.json');
  assert.deepEqual(ids(run('SODIUM HYALURONATE CROSSPOLYMER')), []);
  assert.deepEqual(ids(run('HYDROLYZED HYALURONIC ACID')), [], 'the independent review does not cover this form');
  assert.deepEqual(ids(run('HYDROXYPROPYLTRIMONIUM HYALURONATE')), [], 'a form the source does not cover stays unmatched');
  assert.deepEqual(ids(run('SALICYLIC ACID')), ['salicylic-acid']);
  // a longer name that IS a known active wins over the shorter one inside it
  const longer = [{ id: 'short', name: 'Short', inciAliases: ['Salicylic Acid'], category: 'bha' }, { id: 'long', name: 'Long', inciAliases: ['Capryloyl Salicylic Acid'], category: 'bha' }];
  assert.deepEqual(ids(run('CAPRYLOYL SALICYLIC ACID'), longer), ['long']);
});

test('lookalikes: each one really contains an active name and is not itself an alias', () => {
  const keys = realActives.flatMap((a) => a.inciAliases).map((x) => x.toLowerCase());
  for (const name of lookalikes) {
    assert.ok(keys.some((k) => name.toLowerCase().includes(k)), `${name} contains no known active name`);
    assert.ok(!keys.includes(name.toLowerCase()), `${name} is an alias`);
  }
});

test('list without commas but with periods, or only spaces, still works (long enough to be a label)', () => {
  assert.deepEqual(ids('Aqua. Propanediol. Niacinamide. Xanthan Gum. Phenoxyethanol'), ['niacinamide']);
  assert.deepEqual(ids('Aqua Propanediol Niacinamide Retinol Xanthan Gum Carbomer Phenoxyethanol'), ['niacinamide', 'retinol']);
});

test('no regressions: normal comma, semicolon and line-break lists give the same results as before', () => {
  const same = (text, expected) => {
    assert.deepEqual(ids(text), expected, text);
    const read = readList(text, realActives);
    assert.deepEqual(read.scanOnlyIds, [], `no scan note for: ${text}`);
  };
  same('Aqua, Propanediol, Niacinamide, Retinol, Tocopherol', ['niacinamide', 'retinol', 'tocopherol']);
  same('Aqua; Niacinamide; Sodium Hyaluronate', ['niacinamide', 'hyaluronic-acid']);
  same('Aqua\nGlycolic Acid\nSalicylic Acid', ['glycolic-acid', 'salicylic-acid']);
  same('Ingredients: Aqua, Vitamin C (Ascorbic Acid), Hydroxypinacolone Retinoate', ['l-ascorbic-acid', 'hydroxypinacolone-retinoate']);
  // exact names stay exact in comma lists
  same('Retinoic Acid, Retinol Palmitate, Retinyl', []);
  same('Hyaluronic Acid Crosspolymer', []);
  same('Salicylic Acid Sodium Salt', []);
  same('Aqua (Retinol-free), Propanediol', []);
  same('Niacinamide 5%, Retinol 0.3%', ['niacinamide', 'retinol']); // a printed strength is ignored when matching
});

test('the API tells the page to show the note only when the scan found an active the split did not', () => {
  const scanned = analyzeRequest({ text: LABEL }).body;
  assert.equal(scanned.wholeTextScan, true);
  // sorted by priority: the common ones first, then caffeine (2), then LHA (3)
  assert.deepEqual(scanned.actives.map((a) => a.id), ['niacinamide', 'glycolic-acid', 'hyaluronic-acid', 'tocopherol', 'caffeine', 'capryloyl-salicylic-acid']);
  assert.equal(scanned.spans.length, 6);
  const normal = analyzeRequest({ text: 'Aqua, Niacinamide, Retinol' }).body;
  assert.equal('wholeTextScan' in normal, false);
  // found by the split already: the scan adds nothing new, so no note
  const both = analyzeRequest({ text: 'Niacinamide, Aqua. Propanediol. Xanthan Gum. Carbomer. Phenoxyethanol. Niacinamide' }).body;
  assert.equal('wholeTextScan' in both, false);
  assert.match(SCAN_NOTE, /^Your list didn't use commas, so we searched the whole text\.$/);
});

test('bad input and the 5,000 character cap behave as before', () => {
  assert.deepEqual(readList(undefined, realActives), { spans: [], scanOnlyIds: [] });
  assert.deepEqual(readList('Aqua', null), { spans: [], scanOnlyIds: [] });
  assert.deepEqual(ids(`${'AQUA. '.repeat(1200)}NIACINAMIDE`), [], 'beyond 5,000 characters is not read');
  assert.deepEqual(ids(`NIACINAMIDE. ${'AQUA. '.repeat(1200)}`), ['niacinamide']);
});

test('home view: a hidden place for the whole-text note, next to the truncated note', async () => {
  const ejs = require('ejs');
  const path = require('node:path');
  const { categoryLabel } = require('../public/analyse-helpers');
  const html = await ejs.renderFile(path.join(__dirname, '..', 'views', 'home.ejs'), { title: 'T', actives: realActives, categoryLabel, currentUser: null, csrfToken: () => 'tok' });
  assert.match(html, /<p id="results-truncated"[^>]*hidden><\/p>\s*<p id="results-scan-note" class="field__hint" hidden><\/p>/);
});

test('"Your List" grows with its content (no inner scroll) and the scan note is plain small muted text, not a box', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', 'style.css'), 'utf8');
  const marked = /\n\.marked \{([^}]*)\}/.exec(css)[1];
  assert.doesNotMatch(marked, /max-height|overflow:\s*(auto|scroll)/);
  const view = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'views', 'home.ejs'), 'utf8');
  assert.doesNotMatch(view.match(/<p id="results-marked"[^>]*>/)[0], /tabindex/);
  assert.doesNotMatch(view.match(/<p id="results-scan-note"[^>]*>/)[0], /notice/);
});
