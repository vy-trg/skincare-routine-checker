// Pure-function tests with small fixtures: no database, no Express.
const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeRoutine } = require('./routine-summary');

const actives = [
  { id: 'retinol', name: 'Retinol', inciAliases: ['Retinol'], category: 'retinoid' },
  { id: 'glycolic-acid', name: 'Glycolic Acid', inciAliases: ['Glycolic Acid'], category: 'aha' },
  { id: 'niacinamide', name: 'Niacinamide', inciAliases: ['Niacinamide'], category: 'brightening' },
];

const rules = [
  {
    id: 'aha-retinoid',
    a: 'aha',
    b: 'retinoid',
    severity: 'caution',
    scope: 'same-routine',
    reason: 'Reason.',
    sourceUrl: 'https://example.org/x',
  },
];

const product = (id, name, ingredients_raw) => ({ id, name, ingredients_raw });
const summarize = (products) => summarizeRoutine(products, actives, rules);

test('routine summary: invalid input gives an empty result and never throws', () => {
  for (const value of [undefined, null, 'text', 5, {}]) {
    assert.deepEqual(summarizeRoutine(value, actives, rules), { actives: [], warnings: [], products: [] });
  }
  assert.deepEqual(summarizeRoutine([], null, rules), { actives: [], warnings: [], products: [] });
});

test('routine summary: an empty routine has no actives and no warnings', () => {
  assert.deepEqual(summarize([]), { actives: [], warnings: [], products: [], productsWithActives: 0 });
});

test('routine summary: lists the actives of each product with the products that contain them', () => {
  const result = summarize([
    product(1, 'Serum', 'Aqua, Niacinamide, Glycerin'),
    product(2, 'Cream', 'Aqua, Niacinamide, Urea'),
  ]);
  assert.deepEqual(result.actives, [
    { id: 'niacinamide', name: 'Niacinamide', category: 'brightening', products: ['Serum', 'Cream'] },
  ]);
  assert.deepEqual(result.warnings, []);
});

test('routine summary: a warning names both actives and the two products involved', () => {
  const result = summarize([
    product(1, 'Peel', 'Aqua, Glycolic Acid'),
    product(2, 'Night cream', 'Aqua, Retinol'),
  ]);
  assert.equal(result.warnings.length, 1);
  const [warning] = result.warnings;
  assert.equal(warning.ruleId, 'aha-retinoid');
  assert.deepEqual(warning.actives, ['glycolic-acid', 'retinol']);
  assert.deepEqual(warning.details, [
    { id: 'glycolic-acid', name: 'Glycolic Acid' },
    { id: 'retinol', name: 'Retinol' },
  ]);
  assert.equal('inSameProduct' in warning, false, 'the same-product flag is gone: only different products are compared');
  const byId = Object.fromEntries(result.actives.map((active) => [active.id, active.products]));
  assert.deepEqual(byId, { 'glycolic-acid': ['Peel'], retinol: ['Night cream'] });
});

test('routine summary: two conflicting actives inside ONE product are not flagged', () => {
  const result = summarize([product(1, 'Combo', 'Aqua, Retinol, Glycolic Acid')]);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.actives.length, 2, 'both actives are still listed');
  assert.equal(result.productsWithActives, 1);
});

test('routine summary: the same two actives in two DIFFERENT products are flagged', () => {
  const result = summarize([product(1, 'Peel', 'Glycolic Acid'), product(2, 'Night cream', 'Retinol')]);
  assert.equal(result.warnings.length, 1);
  assert.equal(result.productsWithActives, 2);
});

test('routine summary: a combo product does not hide a conflict with another product', () => {
  // The combo holds both; the separate retinol product still meets the combo's glycolic acid, and the peel meets the combo's retinol.
  const withPeel = summarize([product(1, 'Combo', 'Retinol, Glycolic Acid'), product(2, 'Peel', 'Glycolic Acid')]);
  assert.equal(withPeel.warnings.length, 1, 'combo retinol meets the peel\'s glycolic acid');
  const withCream = summarize([product(1, 'Combo', 'Retinol, Glycolic Acid'), product(2, 'Cream', 'Retinol')]);
  assert.equal(withCream.warnings.length, 1, 'combo glycolic acid meets the cream\'s retinol');
  const withOther = summarize([product(1, 'Combo', 'Retinol, Glycolic Acid'), product(2, 'Plain', 'Aqua, Niacinamide')]);
  assert.deepEqual(withOther.warnings, [], 'a product with other actives does not create a conflict');
});

test('routine summary: the result does not depend on the order of the products', () => {
  const a = summarize([product(1, 'Combo', 'Retinol, Glycolic Acid'), product(2, 'Peel', 'Glycolic Acid')]);
  const b = summarize([product(2, 'Peel', 'Glycolic Acid'), product(1, 'Combo', 'Retinol, Glycolic Acid')]);
  assert.deepEqual(a.warnings.map((w) => w.ruleId), b.warnings.map((w) => w.ruleId));
  assert.equal(a.warnings.length, b.warnings.length);
});

test('routine summary: the same active in several products gives one warning, not several', () => {
  const result = summarize([
    product(1, 'Peel A', 'Glycolic Acid'),
    product(2, 'Peel B', 'Glycolic Acid'),
    product(3, 'Night cream', 'Retinol'),
  ]);
  assert.equal(result.warnings.length, 1);
  assert.deepEqual(result.actives.find((active) => active.id === 'glycolic-acid').products, ['Peel A', 'Peel B']);
});

test('routine summary: no warning when no rule matches', () => {
  const result = summarize([product(1, 'Serum', 'Niacinamide'), product(2, 'Cream', 'Retinol')]);
  assert.equal(result.actives.length, 2);
  assert.deepEqual(result.warnings, []);
});

test('routine summary: products with unreadable rows are skipped', () => {
  const result = summarize([null, 'x', { id: 1, name: 'No list' }, { id: 2, name: 'Bad', ingredients_raw: 5 }, product(3, 'Ok', 'Retinol')]);
  assert.deepEqual(result.actives.map((active) => active.id), ['retinol']);
});

test('routine summary: the result does not depend on the order of the products', () => {
  const rows = [product(1, 'Peel', 'Glycolic Acid'), product(2, 'Night cream', 'Retinol')];
  const forward = summarize(rows);
  const backward = summarize([...rows].reverse());
  assert.deepEqual(forward.warnings, backward.warnings);
});

test('routine summary: does not change its inputs', () => {
  const rows = [product(1, 'Peel', 'Glycolic Acid'), product(2, 'Night cream', 'Retinol')];
  const copy = JSON.parse(JSON.stringify({ rows, actives, rules }));
  summarize(rows);
  assert.deepEqual({ rows, actives, rules }, copy);
});

test('routine summary: works with the real data files', () => {
  const result = summarizeRoutine([
    product(1, 'Peel', 'Aqua, Glycolic Acid'),
    product(2, 'Night cream', 'Aqua, Retinol'),
  ]);
  assert.deepEqual(result.warnings.map((warning) => warning.ruleId), ['aha-retinoid']);
  assert.ok(result.warnings[0].sourceUrl.startsWith('https://'));
});

test('routine summary: each product lists its own actives in label order, with the category of the first', () => {
  const result = summarize([
    product(7, 'Night Serum', 'Aqua, Retinol, Niacinamide'),
    product(3, 'Toner', 'Aqua, Glycolic Acid'),
    product(9, 'Plain Cream', 'Aqua, Cetyl Alcohol'),
  ]);
  assert.deepEqual(result.products, [
    {
      id: 7,
      name: 'Night Serum',
      actives: [
        { id: 'retinol', name: 'Retinol', category: 'retinoid' },
        { id: 'niacinamide', name: 'Niacinamide', category: 'brightening' },
      ],
      mainCategory: 'retinoid',
    },
    { id: 3, name: 'Toner', actives: [{ id: 'glycolic-acid', name: 'Glycolic Acid', category: 'aha' }], mainCategory: 'aha' },
    { id: 9, name: 'Plain Cream', actives: [], mainCategory: null },
  ]);
});

test('routine summary: the main category follows the ingredient list, not the order the actives are defined in', () => {
  const [first] = summarize([product(1, 'Mix', 'Niacinamide, Glycolic Acid, Retinol')]).products;
  assert.equal(first.mainCategory, 'brightening');
  assert.deepEqual(first.actives.map((a) => a.id), ['niacinamide', 'glycolic-acid', 'retinol']);
});

test('routine summary: unusable rows are left out of the product list as well', () => {
  const result = summarize([null, { id: 1, name: 'No Ingredients' }, product(2, 'Fine', 'Retinol')]);
  assert.deepEqual(result.products.map((p) => p.id), [2]);
});
