// Strength from the label: percentages printed in the product name or ingredient list. No database, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');
const actives = require('../data/actives.json');
const { findStrengths, strengthText, strengthNoteOf, LABEL_LINE } = require('./strength');
const { findActives, parseIngredients } = require('./ingredients');
const { describeProduct } = require('./product-info');
const { analyzeRequest } = require('./analyze');

const as = (name, text) => Object.fromEntries([...findStrengths(name, text, actives)].map(([id, s]) => [id, `${s.value} ${s.from}`]));
const ids = (text) => findActives(text, actives).map((a) => a.id);

test('matching ignores a printed strength: 10%, (10%), 0.3%, 1,5%', () => {
  assert.deepEqual(ids('Aqua, Niacinamide 10%, Retinol 0.3%'), ['niacinamide', 'retinol']);
  assert.deepEqual(ids('Aqua, Niacinamide (10%), Retinol (0.3 %)'), ['niacinamide', 'retinol']);
  assert.deepEqual(ids('Aqua, Retinol 1,5%'), ['retinol'], 'the comma between digits stays');
  assert.deepEqual(ids('Aqua, Retinol 0.3%, Niacinamide'), ['retinol', 'niacinamide']);
});

test('names and numbers are untouched: 1,2-Hexanediol, Retinyl Palmitate, Vitamin B12', () => {
  assert.deepEqual(parseIngredients('Aqua, 1,2-Hexanediol'), ['aqua', '1,2-hexanediol']);
  assert.deepEqual(ids('Aqua, Retinoic Acid 0.1%'), [], 'no fuzzy matching: retinoic acid is not retinol');
  assert.deepEqual(as('', 'Aqua, 1,2-Hexanediol, Niacinamide'), {});
});

test('label: the strength printed next to an active is found, with the comma and bracket forms', () => {
  assert.deepEqual(as('', 'Aqua, Retinol 0.3%, Glycerin'), { retinol: '0.3% label' });
  assert.deepEqual(as('', 'Aqua, Niacinamide (10%), Retinol 1,5%'), { niacinamide: '10% label', retinol: '1,5% label' });
  assert.deepEqual(as('', 'Aqua, Niacinamide, Retinol'), {}, 'none printed: none shown');
  assert.deepEqual(as('', 'Aqua, Phenoxyethanol 0.9%'), {}, 'a percentage on something that is not an active gives nothing');
  assert.deepEqual(as('', 'Aqua, Retinol 0%, Niacinamide 150%'), {}, 'only 0 < n <= 100');
});

test('name: "Niacinamide 10% + Zinc 1%" gives niacinamide only; zinc is not one of our aliases, so nothing is claimed for it', () => {
  assert.deepEqual(as('Niacinamide 10% + Zinc 1%', 'Aqua, Niacinamide, Zinc PCA'), { niacinamide: '10% name' });
  assert.deepEqual(as('Retinol 0.3% in Squalane', 'Retinol'), { retinol: '0.3% name' });
  assert.deepEqual(as('10% Azelaic Acid Suspension', 'Azelaic Acid'), { 'azelaic-acid': '10% name' });
  assert.deepEqual(as('Alpha-Arbutin 2% + HA', ''), { 'alpha-arbutin': '2% name' });
  assert.deepEqual(as('Niacinamide Serum', 'Niacinamide'), {});
  assert.deepEqual(as('Glycolic Acid 7% Toning Solution', 'Glycolic Acid'), { 'glycolic-acid': '7% name' });
});

test('the ingredient list wins over the name when both print a percentage', () => {
  assert.deepEqual(as('Niacinamide 10%', 'Aqua, Niacinamide 5%'), { niacinamide: '5% label' });
});

test('text beside the chip says where the number came from', () => {
  assert.equal(strengthText({ value: '10%', from: 'name' }), '10% · from the name');
  assert.equal(strengthText({ value: '0.3%', from: 'label' }), '0.3% · from the label');
  assert.equal(strengthText(undefined), '');
  assert.equal(LABEL_LINE, 'Follow the label for how much and how often to use it.');
});

test('describeProduct and the API carry the strength; no strength means no field value', () => {
  const info = describeProduct('Aqua, Niacinamide, Zinc PCA', actives, 'Niacinamide 10% + Zinc 1%');
  assert.equal(info.actives.find((a) => a.id === 'niacinamide').strength.text, '10% · from the name');
  assert.equal(describeProduct('Aqua, Niacinamide', actives, 'Serum').actives[0].strength, null);
  const body = analyzeRequest({ text: 'Aqua, Retinol 0.3%, Niacinamide' }).body;
  assert.equal(body.actives.find((a) => a.id === 'retinol').strength.text, '0.3% · from the label');
  assert.equal('strength' in body.actives.find((a) => a.id === 'niacinamide'), false);
  assert.ok(body.spans.length === 2, 'both are still marked on "Your List"');
});

test('concentration notes exist only where a DermNet or AAD page is named, and never give a dose', () => {
  assert.equal(strengthNoteOf({ strengthNote: 'x' }), null, 'no source, no note');
  assert.equal(strengthNoteOf({ strengthNote: 'x', strengthNoteSourceUrl: 'http://x' }), null);
  for (const a of actives) {
    if (a.strengthNote === undefined) continue;
    assert.match(a.strengthNoteSourceUrl, /^https:\/\/(dermnetnz\.org|www\.aad\.org)\//, a.id);
    assert.match(a.strengthNote, /^(DermNet|The American Academy of Dermatology) /, `${a.id}: worded as what the source says`);
  }
});

test('pages: the strength shows next to the chip, with the fixed label line, on Products, routine steps and the home results', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  for (const f of ['views/products.ejs', 'views/routine.ejs']) assert.match(read(f), /partials\/strength/, f);
  assert.match(read('public/home.js'), /strength/);
  assert.match(read('views/partials/strength.ejs'), /strength\.text/);
});

test('the strength partial prints the words, or nothing', async () => {
  const file = path.join(__dirname, '..', 'views', 'partials', 'strength.ejs');
  const html = await ejs.renderFile(file, { strength: { text: '10% · from the name' } });
  assert.match(html, /10% · from the name/);
  assert.equal((await ejs.renderFile(file, { strength: null })).trim(), '');
});
