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
