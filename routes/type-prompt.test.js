// "Looks like a Patch. Change type?" Fake store and fake user: no database, no app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const { createProductsRouter } = require('./products');
const { typePrompt } = require('../lib/product-types');
const { buildWeek, SAME_NOTE } = require('../lib/week');
const { EVERY_DAY } = require('../lib/schedule');

async function withServer(user, store, run) {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.use(express.urlencoded({ extended: false }));
  app.use((req, res, next) => { req.user = user; req.isAuthenticated = () => Boolean(user); res.locals.currentUser = user; res.locals.csrfToken = () => 'tok'; next(); });
  app.use('/products', createProductsRouter(store));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try { await run(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((resolve) => server.close(resolve)); }
}
const me = { id: 7, email: 'a@b.co' };
const post = (fields) => ({ method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });
function fakeStore(rows) {
  const calls = [];
  return {
    calls,
    list: async () => rows,
    setType: async (userId, id, type) => { calls.push(['setType', userId, id, type]); return userId === 7 && id === 5 ? { id, name: 'Dark Spot Patch' } : null; },
  };
}
const row = (type, name = 'Dark Spot Patch') => ({ id: 5, name, ingredients_raw: 'Aqua', product_type: type, opened_on: null, pao_months: null });

test('typePrompt: only for a saved "other" whose name suggests a specific type; never for a blank, a specific or no guess', () => {
  assert.deepEqual(typePrompt('other', 'Dark Spot Patch'), { type: 'patch', label: 'Patch' });
  assert.deepEqual(typePrompt('other', 'Daily Sunscreen SPF 50'), { type: 'sunscreen', label: 'Sunscreen' });
  assert.equal(typePrompt('other', 'Mystery Product'), null, 'no guess, no prompt');
  assert.equal(typePrompt(null, 'Dark Spot Patch'), null, 'not saved: the guess is already used at display time');
  assert.equal(typePrompt('serum', 'Dark Spot Patch'), null, 'a chosen type is never questioned');
  assert.equal(typePrompt('patch', 'Dark Spot Patch'), null);
  assert.equal(typePrompt(undefined, undefined), null);
});

test('Products page: the prompt shows as a POST form with a CSRF token, the guessed type and the product name in its label', async () => {
  await withServer(me, fakeStore([row('other')]), async (base) => {
    const html = await (await fetch(`${base}/products`)).text();
    assert.match(html, /<form method="post" action="\/products\/5\/type" class="type-prompt">/);
    assert.match(html, /name="_csrf" value="tok"/);
    assert.match(html, /name="type" value="patch"/);
    assert.match(html, /Looks like a Patch\./);
    assert.match(html, /aria-label="Change type of Dark Spot Patch to Patch">Change type\?<\/button>/);
  });
  for (const type of [null, 'serum']) {
    await withServer(me, fakeStore([row(type)]), async (base) => {
      assert.doesNotMatch(await (await fetch(`${base}/products`)).text(), /type-prompt/, `saved ${type}: no prompt`);
    });
  }
});

test('POST /products/:id/type: sets the type for this user only, a real type from the list only, nothing else changes', async () => {
  const store = fakeStore([row('other')]);
  await withServer(me, store, async (base) => {
    const ok = await fetch(`${base}/products/5/type`, post({ type: 'patch', from: 'products' }));
    assert.equal(ok.status, 302);
    assert.equal(ok.headers.get('location'), '/products?updated=5');
    assert.deepEqual(store.calls, [['setType', 7, 5, 'patch']]);
    const am = await fetch(`${base}/products/5/type`, post({ type: 'patch', from: 'am' }));
    assert.equal(am.headers.get('location'), '/routines/am#step-am-5');
    const evil = await fetch(`${base}/products/5/type`, post({ type: 'patch', from: 'https://evil.example' }));
    assert.equal(evil.headers.get('location'), '/products?updated=5', 'an unknown "from" never leaves the app');
    for (const type of ['', 'other', 'nonsense', undefined]) {
      const before = store.calls.length;
      const res = await fetch(`${base}/products/5/type`, post(type === undefined ? {} : { type }));
      assert.equal(res.status, 404, String(type));
      assert.equal(store.calls.length, before, 'a bad type never reaches the store');
    }
    assert.equal((await fetch(`${base}/products/abc/type`, post({ type: 'patch' }))).status, 404);
    assert.equal((await fetch(`${base}/products/0/type`, post({ type: 'patch' }))).status, 404);
  });
  await withServer({ id: 8, email: 'x@y.co' }, fakeStore([]), async (base) => {
    assert.equal((await fetch(`${base}/products/5/type`, post({ type: 'patch' }))).status, 404, "someone else's product");
  });
});

test('the store only updates a product of this user, and only the type', async () => {
  const { createProductStore } = require('../db/products');
  const queries = [];
  const store = createProductStore({ query: async (sql, params) => { queries.push([sql, params]); return { rows: [{ id: 5, name: 'x' }] }; } });
  await store.setType(7, 5, 'patch');
  assert.match(queries[0][0], /UPDATE products SET product_type = \$3 WHERE id = \$1 AND user_id = \$2/);
  assert.deepEqual(queries[0][1], [5, 7, 'patch']);
});

test('routine step: the prompt is on the step with the right period and the same form', () => {
  const view = fs.readFileSync(path.join(__dirname, '..', 'views', 'routine.ejs'), 'utf8');
  assert.match(view, /partials\/type-prompt', \{ id: item\.id, name: item\.name, prompt: item\.typePrompt, from: panel\.period \}/);
  const { buildRoutinePage } = require('../lib/routine-page');
  const rows = [{ ...row('other'), position: 1, days: 127 }];
  const built = buildRoutinePage({ period: 'am', rowsByPeriod: { am: rows, pm: [] }, allProducts: rows, today: new Date('2026-12-02T10:00:00Z') });
  assert.deepEqual(built.panels[0].items[0].typePrompt, { type: 'patch', label: 'Patch' });
});

const item = (id, name, days) => ({ id, name, days, type: 'other', typeName: 'Other', pao: null });
const page = (items) => ({ panels: [{ period: 'am', shortLabel: 'Morning', items, warnings: [] }, { period: 'pm', shortLabel: 'Evening', items: [], warnings: [] }] });

test('week: no specific days means no picker, no whole-week section, and the routine once with the plain note', async () => {
  const week = buildWeek(page([item(1, 'Cleanser', EVERY_DAY), item(2, 'Serum', EVERY_DAY)]), 'tue');
  assert.equal(week.hasSpecificDays, false);
  assert.equal(week.sameNote, 'Every day is the same right now. Use Change Days on a routine step to plan different days.');
  assert.equal(SAME_NOTE, week.sameNote);
  const ejs = require('ejs');
  const html = await ejs.renderFile(path.join(__dirname, '..', 'views', 'week.ejs'), { title: 'Week', week, currentUser: { id: 1 }, csrfToken: () => 't' });
  assert.ok(html.includes(week.sameNote));
  assert.doesNotMatch(html, /week__picker|See the Whole Week|data-pick/);
  assert.match(html, /Cleanser/);
  assert.match(html, /Serum/);
  assert.equal((html.match(/class="week__row"/g) || []).length, 2, 'each product once');
});

test('week: with specific days the picker and the whole week stay, and a product used only on the chosen day says so', async () => {
  const tue = 1 << 1;
  const week = buildWeek(page([item(1, 'Cleanser', EVERY_DAY), item(2, 'Acid Toner', tue), item(3, 'Retinol', tue | (1 << 4))]), 'tue');
  assert.equal(week.hasSpecificDays, true);
  const byName = Object.fromEntries(week.selected.periods[0].products.map((p) => [p.name, p.daysNote]));
  assert.deepEqual(byName, { Cleanser: null, 'Acid Toner': 'Only on Tue', Retinol: 'Tue, Fri' }, 'specific days are named; every day says nothing');
  const ejs = require('ejs');
  const html = await ejs.renderFile(path.join(__dirname, '..', 'views', 'week.ejs'), { title: 'Week', week, currentUser: { id: 1 }, csrfToken: () => 't' });
  assert.match(html, /week__picker/);
  assert.match(html, /See the Whole Week/);
  assert.equal((html.match(/Only on Tue/g) || []).length, 1);
  assert.doesNotMatch(html, new RegExp(week.sameNote));
});

test('empty week keeps its own message and shows no picker either', async () => {
  const week = buildWeek(page([]), null);
  const ejs = require('ejs');
  const html = await ejs.renderFile(path.join(__dirname, '..', 'views', 'week.ejs'), { title: 'Week', week, currentUser: { id: 1 }, csrfToken: () => 't' });
  assert.match(html, /Nothing in your routines yet/);
  assert.doesNotMatch(html, /week__picker/);
});

test('password field: white also when autofilled, the button has no background, 44px target and aria are kept', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
  assert.match(css, /\.pw input:-webkit-autofill[^{]*\{[^}]*box-shadow: 0 0 0 1000px #fff inset/);
  assert.match(css, /\.pw__toggle, \.pw__toggle:hover, \.pw__toggle:focus, \.pw__toggle:active \{ background: transparent; \}/);
  assert.doesNotMatch(css, /\.pw__toggle:hover \{ background: var\(--sky-tint\)/);
  assert.match(css, /\.pw__toggle \{[^}]*min-width: 44px; min-height: 44px/);
});
