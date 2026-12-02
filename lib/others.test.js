// Other Ingredients (CosIng): the data file, the matching, the API field and the page. No network, no browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');
const others = require('../data/others.json');
const actives = require('../data/actives.json');
const { findOthers, publicOther, NOTE, FUNCTIONS_NOTE, CREDIT, SOURCE_NAME } = require('./others');
const { analyzeRequest } = require('./analyze');
const { matchKey, findActives } = require('./ingredients');
const labels = require('./batch3-labels');
const H = require('../public/analyse-helpers');

const names = (text) => findOthers(text).map((o) => o.name);

test('data/others.json: shape, unique ids and names, CosIng detail pages only, functions in CosIng capitals', () => {
  assert.equal(others.length, 41);
  const ids = new Set();
  const keys = new Set();
  for (const o of others) {
    assert.deepEqual(Object.keys(o).sort(), ['functions', 'id', 'inciAliases', 'name', 'sourceUrl'], o.id);
    assert.match(o.id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(!ids.has(o.id), `duplicate id ${o.id}`);
    ids.add(o.id);
    assert.equal(o.inciAliases.length, 1, 'only the INCI name CosIng shows');
    for (const alias of o.inciAliases) {
      assert.ok(!keys.has(matchKey(alias)), `duplicate alias ${alias}`);
      keys.add(matchKey(alias));
      assert.equal(matchKey(alias), matchKey(o.name), `${o.name}: the name is the INCI name`);
    }
    assert.match(o.sourceUrl, /^https:\/\/ec\.europa\.eu\/growth\/tools-databases\/cosing\/details\/\d+$/, o.id);
    assert.ok(o.functions.length >= 1);
    for (const f of o.functions) assert.match(f, /^[A-Z][A-Z -]*[A-Z]$/, `${o.id}: ${f} is as CosIng shows it`);
  }
});

test('data/others.json: none of these is an active (an ingredient is in one list or the other)', () => {
  const activeKeys = new Set(actives.flatMap((a) => a.inciAliases.map(matchKey)));
  for (const o of others) assert.ok(!activeKeys.has(matchKey(o.name)), `${o.name} is also an active`);
});

test('findOthers: whole names only, ignoring case, hyphens and spaces; each once, in label order', () => {
  assert.deepEqual(names('Aqua, XANTHAN GUM, phenoxyethanol, Xanthan Gum'), ['Aqua', 'Xanthan gum', 'Phenoxyethanol']);
  assert.deepEqual(names('Polyglycerin 3\nSodium Hydroxide; Parfum'), ['Polyglycerin-3', 'Sodium hydroxide', 'Parfum']);
  assert.deepEqual(names('Alcohol Denat., 1,2-Hexanediol'), ['Alcohol denat.', '1,2-Hexanediol']);
  assert.deepEqual(names('Aqua, Glycerin, Niacinamide'), ['Aqua']);
  assert.deepEqual(names('Glycerin, Niacinamide'), []);
});

test('findOthers: no fuzzy matching and no part-of-a-name matching', () => {
  for (const near of ['Sodium Hydroxymethylglycinate', 'Hydroxypropyl Xanthan Gum', 'Xanthan Gum Crosspolymer', 'Citric Acid Ester', 'Dimethicone Crosspolymer', 'Phenoxyethanol Blend', 'Silica Dimethyl Silylate', 'Fragrance/Perfume', 'Water/Eau']) {
    assert.deepEqual(names(`Glycerin, ${near}`), [], near);
  }
  assert.deepEqual(findOthers(null), []);
  assert.deepEqual(findOthers('Aqua', null), []);
});

test('real labels: the base ingredients they list are found by their CosIng names', () => {
  assert.deepEqual(names(labels.ceraveSa).sort(), ['Aqua', 'Carbomer', 'Cocamidopropyl hydroxysultaine', 'Disodium EDTA', 'Ethylhexylglycerin', 'Phenoxyethanol', 'Sodium benzoate', 'Sodium lauroyl sarcosinate', 'Sodium methyl cocoyl taurate', 'Tetrasodium EDTA', 'Xanthan gum']);
  // The actives are untouched: an "other" never appears among them.
  const activeIds = findActives(labels.ceraveSa, actives).map((a) => a.id);
  assert.ok(!activeIds.includes('xanthan-gum'));
});

test('API: others come with CosIng functions exactly as listed, the CosIng link and the source name; none when none are found', () => {
  const { status, body } = analyzeRequest({ text: 'Aqua, Niacinamide, Xanthan Gum, Phenoxyethanol' });
  assert.equal(status, 200);
  assert.deepEqual(body.actives.map((a) => a.id), ['niacinamide']);
  assert.deepEqual(body.others.map((o) => o.id), ['aqua', 'xanthan-gum', 'phenoxyethanol']);
  assert.deepEqual(Object.keys(body.others[0]).sort(), ['functions', 'id', 'name', 'sourceName', 'sourceUrl']);
  assert.equal(body.others[0].sourceName, SOURCE_NAME);
  assert.deepEqual(body.others[2].functions, ['ANTIMICROBIAL', 'PRESERVATIVE']);
  assert.ok(!('inciAliases' in body.others[0]));
  assert.deepEqual(analyzeRequest({ text: 'Glycerin, Niacinamide' }).body.others, []);
  assert.deepEqual(publicOther(others[0]), body.others[0].id === others[0].id ? body.others[0] : publicOther(others[0]));
});

test('formatFunctions: CosIng words with the capitals taken down; bad values skipped', () => {
  assert.equal(H.formatFunctions(['SKIN CONDITIONING - EMOLLIENT', 'SOLVENT']), 'Skin conditioning - emollient, Solvent');
  assert.equal(H.formatFunctions(['VISCOSITY CONTROLLING']), 'Viscosity controlling');
  assert.equal(H.formatFunctions(['', null, 4, ' BINDING ']), 'Binding');
  assert.equal(H.formatFunctions(undefined), '');
  assert.equal(H.formatFunctions('BINDING'), '');
});

test('page: the Other Ingredients section is hidden until results, with the CosIng credit and the fixed line', async () => {
  const html = await ejs.renderFile(path.join(__dirname, '..', 'views', 'home.ejs'), { title: 'T', actives: require('./known-actives').knownActivesList(actives), categoryLabel: H.categoryLabel, typeOptions: [], paoChoices: [], currentUser: null, csrfToken: () => 't' });
  assert.match(html, /<details id="results-others" class="others" hidden>/);
  assert.doesNotMatch(html, /<details id="results-others"[^>]* open/, 'closed by default');
  assert.match(html, /<summary[^>]*><span>Other Ingredients \(<span id="results-others-count">/);
  assert.ok(html.includes(NOTE), 'the fixed line is on the page');
  assert.ok(html.includes(CREDIT), 'the credit is on the page');
  assert.equal(NOTE, 'CosIng is an information database and does not say whether an ingredient is approved or suits you.');
  assert.equal(CREDIT, 'CosIng, European Commission (CC BY 4.0)');
});

test('home.js shows others with text nodes only (no innerHTML), as links only when https', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'home.js'), 'utf8');
  const part = js.slice(js.indexOf('function showOthers'), js.indexOf('async function analyse'));
  assert.ok(part.length > 100);
  assert.doesNotMatch(part, /innerHTML|insertAdjacentHTML/);
  assert.match(part, /H\.safeHref\(other\.sourceUrl\)/);
  assert.match(part, / on CosIng \(opens in a new tab\)/, 'the name is the link');
  assert.doesNotMatch(part, /Source: CosIng/, 'no repeated source line per item');
  assert.match(part, /H\.splitFunctions\(other\.functions, 3\)/);
});

test('help explains Other Ingredients and keeps the CosIng caveat', async () => {
  const html = await ejs.renderFile(path.join(__dirname, '..', 'views', 'help.ejs'), { title: 'Help', currentUser: null, csrfToken: () => 't' });
  assert.match(html, /What are Other Ingredients\?/);
  assert.match(html, /does not say whether an ingredient is approved or suits you/);
});

test('findOthers: an item with a slash is split and each part must equal a name exactly; whole names that contain a slash still match', () => {
  assert.deepEqual(names('Parfum/Fragrance'), ['Parfum']);
  assert.deepEqual(names('Aqua/Water, Glycerin'), ['Aqua']);
  assert.deepEqual(names('AQUA / WATER / EAU, Xanthan Gum/Phenoxyethanol'), ['Aqua', 'Xanthan gum', 'Phenoxyethanol']);
  assert.deepEqual(names('Ammonium Acryloyldimethyltaurate/VP Copolymer'), ['Ammonium acryloyldimethyltaurate/VP copolymer'], 'the INCI name has a slash itself: tried whole first');
  assert.deepEqual(names('Parfum/Fragrance, Parfum'), ['Parfum'], 'each entry once');
  assert.deepEqual(names('Fragrance/Perfume'), [], 'parts that are not names match nothing');
  assert.deepEqual(names('Xanthan Gum Crosspolymer/Aqua'), ['Aqua'], 'a part is matched exactly, never loosely');
  const aqua = others.find((o) => o.id === 'aqua');
  assert.deepEqual(aqua.functions, ['SOLVENT']);
  assert.equal(aqua.sourceUrl, 'https://ec.europa.eu/growth/tools-databases/cosing/details/31959');
});

test('splitFunctions: at most 3 in CosIng order, the rest kept and counted, nothing dropped', () => {
  const six = ['ANTISTATIC', 'CLEANSING', 'FOAMING', 'HAIR CONDITIONING', 'SKIN CONDITIONING - EMOLLIENT', 'VISCOSITY CONTROLLING'];
  const parts = H.splitFunctions(six, 3);
  assert.deepEqual(parts, { shown: 'Antistatic, Cleansing, Foaming', rest: 'Hair conditioning, Skin conditioning - emollient, Viscosity controlling', more: 3 });
  assert.equal(`${parts.shown}, ${parts.rest}`, H.formatFunctions(six), 'shown plus rest is everything, in order');
  assert.deepEqual(H.splitFunctions(['BINDING', 'SOLVENT', 'PRESERVATIVE'], 3), { shown: 'Binding, Solvent, Preservative', rest: '', more: 0 });
  assert.deepEqual(H.splitFunctions(['SOLVENT'], 3), { shown: 'Solvent', rest: '', more: 0 });
  assert.deepEqual(H.splitFunctions(['A', '', null, 'B', 'C', 'D'], 3), { shown: 'A, B, C', rest: 'D', more: 1 }, 'bad values are skipped before counting');
  assert.deepEqual(H.splitFunctions(undefined, 3), { shown: '', rest: '', more: 0 });
  assert.equal(H.splitFunctions(six).more, 3, 'default is 3');
  // Every real entry: nothing lost.
  for (const o of others) {
    const p = H.splitFunctions(o.functions, 3);
    assert.equal(p.more, Math.max(0, o.functions.length - 3), o.id);
    assert.equal(p.rest === '' ? p.shown : `${p.shown}, ${p.rest}`, H.formatFunctions(o.functions), o.id);
  }
});

test('the page and Help say that CosIng lists every function in general, not the role in this product', async () => {
  assert.match(FUNCTIONS_NOTE, /every function an ingredient can have in cosmetics in general, not its role in this product/);
  assert.match(FUNCTIONS_NOTE, /citric acid/);
  assert.match(FUNCTIONS_NOTE, /capital letters taken down/, 'the one change we make is stated');
  const home = await ejs.renderFile(path.join(__dirname, '..', 'views', 'home.ejs'), { title: 'T', actives: require('./known-actives').knownActivesList(actives), categoryLabel: H.categoryLabel, typeOptions: [], paoChoices: [], currentUser: null, csrfToken: () => 't' });
  assert.ok(home.includes(FUNCTIONS_NOTE));
  assert.ok(home.includes(NOTE) && home.includes(CREDIT));
  const help = await ejs.renderFile(path.join(__dirname, '..', 'views', 'help.ejs'), { title: 'Help', currentUser: null, csrfToken: () => 't' });
  assert.match(help, /every function an ingredient can have in cosmetics in general, not its role in this product/);
  assert.match(help, /a function such as fragrance on citric acid is expected/);
});

test('home.js: "+N more" is a real button that shows the rest (aria-expanded, aria-controls); the rest is in the page, hidden', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'home.js'), 'utf8');
  const part = js.slice(js.indexOf('function showOthers'), js.indexOf('async function analyse'));
  assert.match(part, /H\.splitFunctions\(other\.functions, 3\)/);
  assert.match(part, /el\('button', 'others__more'/);
  assert.match(part, /aria-expanded/);
  assert.match(part, /aria-controls/);
  assert.match(part, /rest\.hidden = true/);
  assert.doesNotMatch(part, /innerHTML/);
});

test('trailing batch code on the last item is ignored: CeraVe, Effaclar and Medicube fixtures', () => {
  const { parseIngredients } = require('./ingredients');
  const cerave = names(labels.ceraveSa);
  assert.equal(cerave.length, 11);
  assert.ok(cerave.includes('Ethylhexylglycerin'));
  assert.ok(names(labels.effaclarDuoM).includes('Parfum'), 'PARFUM/FRAGRANCE. N70027100/1 is Parfum');
  assert.ok(names(labels.medicubeZeroPore).includes('Ethylhexylglycerin'));
  assert.deepEqual(names('Aqua, Tocopherol. N70027100/1'), ['Aqua']);
  assert.deepEqual(parseIngredients('Aqua, Tocopherol. N70027100/1').pop(), 'tocopherol');
  assert.deepEqual(parseIngredients('Aqua, Ethylhexylglycerin. (Code F.I.L. D235671/1)').pop(), 'ethylhexylglycerin');
  assert.deepEqual(parseIngredients('Aqua, Ethylhexylglycerin (F.I.L. D235671/1)').pop(), 'ethylhexylglycerin');
  assert.deepEqual(parseIngredients('Aqua, Ethylhexylglycerin. N70027100/1').pop(), 'ethylhexylglycerin');
});

test('trailing code stripping touches only the last item and never numbers or names', () => {
  const { parseIngredients } = require('./ingredients');
  assert.deepEqual(parseIngredients('Aqua, N70027100/1, Glycerin'), ['aqua', 'n70027100/1', 'glycerin'], 'not the last item: kept');
  assert.deepEqual(parseIngredients('Aqua, Retinol 1.5%'), ['aqua', 'retinol 1.5%']);
  assert.deepEqual(parseIngredients('Aqua, 1,2-Hexanediol'), ['aqua', '1,2-hexanediol']);
  assert.deepEqual(parseIngredients('Aqua, Vitamin B12'), ['aqua', 'vitamin b12']);
  assert.deepEqual(parseIngredients('Aqua, CI 77891'), ['aqua', 'ci 77891']);
  assert.deepEqual(parseIngredients('N70027100/1'), ['n70027100/1'], 'a code alone (no period or space before it) is left as it is');
});
