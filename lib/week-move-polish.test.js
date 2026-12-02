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

test('day view: a product with specific days shows them ("Only on Tue" for one day, "Tue, Fri" for several); every day shows nothing', async () => {
  const { buildWeek } = require('./week');
  const { EVERY_DAY } = require('./schedule');
  const item = (id, name, days) => ({ id, name, days, type: 'other', typeName: 'Other', pao: null });
  const page = { panels: [{ period: 'am', shortLabel: 'Morning', warnings: [], items: [item(1, 'Cleanser', EVERY_DAY), item(2, 'Toner', 1 << 1), item(3, 'Retinol', (1 << 1) | (1 << 4)), item(4, 'Mask', (1 << 0) | (1 << 2) | (1 << 4))] }, { period: 'pm', shortLabel: 'Evening', warnings: [], items: [] }] };
  const notes = (day) => Object.fromEntries(buildWeek(page, day).selected.periods[0].products.map((p) => [p.name, p.daysNote]));
  assert.deepEqual(notes('tue'), { Cleanser: null, Toner: 'Only on Tue', Retinol: 'Tue, Fri' });
  assert.deepEqual(notes('fri'), { Cleanser: null, Retinol: 'Tue, Fri', Mask: 'Mon, Wed, Fri' });
  const html = await require('ejs').renderFile(path.join(__dirname, '..', 'views', 'week.ejs'), { title: 'Week', week: buildWeek(page, 'tue'), currentUser: { id: 1 }, csrfToken: () => 't' });
  assert.match(html, /class="week__only">Only on Tue</);
  assert.match(html, /class="week__only">Tue, Fri</);
  assert.equal((html.match(/class="week__only"/g) || []).length, 2, 'Cleanser (every day) has no note');
});
