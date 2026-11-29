const test = require('node:test');
const assert = require('node:assert/strict');
const { summaryLine } = require('./account-page');

test('summary line: counts, singular for one product, zeros and bad input are safe', () => {
  assert.equal(summaryLine({ products: 3, am: 2, pm: 1 }), '3 products saved · Morning routine: 2 steps · Evening routine: 1 step');
  assert.equal(summaryLine({ products: 1, am: 0, pm: 0 }), '1 product saved · Morning routine: 0 steps · Evening routine: 0 steps');
  assert.equal(summaryLine({ products: 0, am: 0, pm: 0 }), '0 products saved · Morning routine: 0 steps · Evening routine: 0 steps');
  assert.equal(summaryLine({ products: 11, am: 8, pm: 11 }), '11 products saved · Morning routine: 8 steps · Evening routine: 11 steps');
  assert.equal(summaryLine({ products: 2, am: 1, pm: 1 }), '2 products saved · Morning routine: 1 step · Evening routine: 1 step');
  for (const bad of [undefined, null, {}, 'x', { products: -1, am: 'a', pm: 1.5 }]) assert.equal(summaryLine(bad), '0 products saved · Morning routine: 0 steps · Evening routine: 0 steps');
});
