const test = require('node:test');
const assert = require('node:assert/strict');
const { addressWithoutToast } = require('../public/routine');

test('addressWithoutToast: removes ?removed= and &at= and keeps the rest', () => {
  assert.equal(addressWithoutToast('http://localhost:3200/routines/pm?removed=3&at=2'), '/routines/pm');
  assert.equal(addressWithoutToast('https://x.example/routines/am?at=2&removed=3'), '/routines/am');
  assert.equal(addressWithoutToast('https://x.example/routines/am?removed=3&other=1#conflicts-am'), '/routines/am?other=1#conflicts-am');
  assert.equal(addressWithoutToast('https://x.example/routines/am'), '/routines/am');
});
