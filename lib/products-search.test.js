const test = require('node:test');
const assert = require('node:assert/strict');
const { matches, statusText } = require('../public/products');

test('search: case-insensitive contains; blank matches everything; odd input never throws', () => {
  assert.equal(matches('Night Serum', 'serum'), true);
  assert.equal(matches('Night Serum', '  NIGHT '), true);
  assert.equal(matches('Night Serum', 'cream'), false);
  for (const q of ['', '   ', null, undefined]) assert.equal(matches('Anything', q), true);
  assert.equal(matches(undefined, 'x'), false);
  assert.equal(matches('Cream (50%)', '(50%'), true, 'no regular expression is built from the text');
});

test('search status: empty without a query, a count otherwise, a clear line for no match', () => {
  assert.equal(statusText(3, 3, ''), '');
  assert.equal(statusText(1, 3, 'se'), 'Showing 1 of 3 products.');
  assert.equal(statusText(1, 1, 'se'), 'Showing 1 of 1 product.');
  assert.equal(statusText(0, 3, ' zz '), 'No products match "zz".');
});
