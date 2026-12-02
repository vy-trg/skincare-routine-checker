const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

test('the Move / Remove-from button is an outline button like Edit and Delete', () => {
  assert.match(read('views', 'routine.ejs'), /<button type="submit" class="button button--quiet button--small" aria-label="<%= item\.move\.label %>/);
});

test('on narrow screens the week arrows keep a real width so the whole day row fits', () => {
  assert.match(read('public', 'style.css'), /@media \(max-width: 40rem\) \{.*\.week__picker \.week__arrow \{ min-width: 2\.25rem; \}/);
});
