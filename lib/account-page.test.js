const test = require('node:test');
const assert = require('node:assert/strict');
const { summaryLine } = require('./account-page');

test('summary line: counts, singular for one product, zeros and bad input are safe', () => {
  assert.equal(summaryLine({ products: 3, am: 2, pm: 1 }), '3 products · 2 in Morning · 1 in Evening');
  assert.equal(summaryLine({ products: 1, am: 0, pm: 0 }), '1 product · 0 in Morning · 0 in Evening');
  assert.equal(summaryLine({ products: 0, am: 0, pm: 0 }), '0 products · 0 in Morning · 0 in Evening');
  for (const bad of [undefined, null, {}, 'x', { products: -1, am: 'a', pm: 1.5 }]) assert.equal(summaryLine(bad), '0 products · 0 in Morning · 0 in Evening');
});
