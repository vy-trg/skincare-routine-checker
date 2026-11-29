const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PRODUCT_TYPES } = require('./product-types');

const schema = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');

test('product types: the CHECK constraint in db/schema.sql lists exactly these types, in this order', () => {
  const table = /CREATE TABLE products \([^]*?\n\);/.exec(schema)[0];
  const check = /product_type TEXT CHECK \(product_type IN \(([^)]*)\)\)/.exec(table);
  assert.ok(check, 'products.product_type has a CHECK');
  assert.deepEqual([...check[1].matchAll(/'([^']+)'/g)].map((m) => m[1]), PRODUCT_TYPES);
});

test('product types: the column is nullable (no NOT NULL), so existing rows stay valid', () => {
  assert.doesNotMatch(/product_type TEXT[^\n]*/.exec(schema)[0], /NOT NULL/);
});

test('product types: kebab-case ids, unique, "other" is last', () => {
  assert.equal(new Set(PRODUCT_TYPES).size, PRODUCT_TYPES.length);
  for (const t of PRODUCT_TYPES) assert.match(t, /^[a-z]+(?:-[a-z]+)*$/);
  assert.equal(PRODUCT_TYPES[PRODUCT_TYPES.length - 1], 'other');
});

const T = require('./product-types');

test('labels: Title Case, "eye-cream" is "Eye Cream", unknown values have no label', () => {
  assert.equal(T.typeLabel('eye-cream'), 'Eye Cream');
  assert.equal(T.typeLabel('moisturiser'), 'Moisturiser');
  assert.equal(T.typeLabel('nope'), '');
  assert.equal(T.typeLabel(undefined), '');
  assert.deepEqual(T.typeOptions().map((o) => o.value), PRODUCT_TYPES);
  for (const o of T.typeOptions()) assert.match(o.label, /^[A-Z][a-z]+(?: [A-Z][a-z]+)?$/);
});

test('parseType: only a listed id; anything else is null', () => {
  assert.equal(T.parseType('serum'), 'serum');
  for (const bad of ['', 'Serum', ' serum', 'nope', undefined, null, ['serum'], 5]) assert.equal(T.parseType(bad), null, String(bad));
});

test('guessType: from the name only, first rule wins, null when unsure', () => {
  const cases = {
    'Gentle Foaming Cleanser': 'cleanser', 'Micellar Water': 'cleanser', 'Cleansing Oil': 'cleanser',
    'Glow Toner': 'toner', 'Snail Essence': 'essence', 'Bright Serum': 'serum', 'Spot Treatment': 'treatment',
    'Eye Cream': 'eye-cream', 'Under Eye Serum': 'eye-cream', 'Barrier Cream': 'moisturiser', 'Daily Moisturizer': 'moisturiser',
    'Face Oil': 'oil', 'Daily Sunscreen SPF 50': 'sunscreen', 'Sunscreen Cream': 'sunscreen', 'Clay Mask': 'mask', 'Pimple Patch': 'patch', 'Eye Patches': 'patch',
    'Oil-Free Moisturiser': 'moisturiser',
  };
  for (const [name, type] of Object.entries(cases)) assert.equal(T.guessType(name), type, name);
  for (const none of ['Night Thing', '', 'Soil Booster', 'Spotless', undefined, null, 5]) assert.equal(T.guessType(none), null, String(none));
});

test('sortByType: list order, other / not set / unknown last, same type keeps its order', () => {
  const items = [
    { n: 'a', t: 'moisturiser' }, { n: 'b', t: null }, { n: 'c', t: 'cleanser' }, { n: 'd', t: 'serum' },
    { n: 'e', t: 'other' }, { n: 'f', t: 'serum' }, { n: 'g', t: 'weird' }, { n: 'h', t: 'sunscreen' },
  ];
  const before = JSON.stringify(items);
  assert.deepEqual(T.sortByType(items, (i) => i.t).map((i) => i.n), ['c', 'd', 'f', 'a', 'h', 'b', 'e', 'g']);
  assert.equal(JSON.stringify(items), before, 'the input is not changed');
});

test('displayType: the saved type, else a guess from the name, else other', () => {
  const { displayType } = require('./product-types');
  assert.equal(displayType('serum', 'Glow Toner'), 'serum');
  assert.equal(displayType(null, 'Glow Toner'), 'toner');
  assert.equal(displayType('nonsense', 'Mystery'), 'other');
});
