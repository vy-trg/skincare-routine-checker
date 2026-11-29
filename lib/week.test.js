const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');
const { buildWeek } = require('./week');
const { dayKey } = require('../public/week');
const { createRoutinesRouter } = require('../routes/routines');

const row = (id, name, days = 127, type = null) => ({ id, name, days, product_type: type, ingredients_raw: 'Aqua' });

test('week: a product shows on exactly the days in its mask, per routine', () => {
  const week = buildWeek({ am: [row(1, 'Cleanser'), row(2, 'Peel', 0b0010101)], pm: [row(2, 'Peel', 0b1000000)] });
  assert.deepEqual(week.days.map((d) => d.day), ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
  const names = (d, p) => d.periods[p].products.map((x) => x.name);
  assert.deepEqual(week.days.map((d) => names(d, 0)), [['Cleanser', 'Peel'], ['Cleanser'], ['Cleanser', 'Peel'], ['Cleanser'], ['Cleanser', 'Peel'], ['Cleanser'], ['Cleanser']]);
  assert.deepEqual(week.days.map((d) => names(d, 1)), [[], [], [], [], [], [], ['Peel']]);
  assert.equal(week.empty, false);
});

test('week: nothing in either routine is empty; bad input does not throw; a bad mask counts as every day', () => {
  assert.equal(buildWeek({ am: [], pm: [] }).empty, true);
  assert.equal(buildWeek({}).empty, true);
  assert.equal(buildWeek(undefined).empty, true);
  assert.equal(buildWeek({ am: [null, row(1, 'A', 999)], pm: 'x' }).days[3].periods[0].products.length, 1);
});

test('week: products follow the routine order (a common order by type), not the order added', () => {
  const week = buildWeek({ am: [row(1, 'Moisturiser', 127, 'moisturiser'), row(2, 'Cleanser', 127, 'cleanser')], pm: [] });
  assert.deepEqual(week.days[0].periods[0].products.map((p) => p.name), ['Cleanser', 'Moisturiser']);
});

test('dayKey: the week starts on Monday (JavaScript Sunday is 0)', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((n) => dayKey(new Date(2026, 10, 29 + n))), ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
});

async function withServer(rows, run) {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.use((req, res, next) => { req.user = { id: 7 }; req.isAuthenticated = () => true; res.locals.currentUser = req.user; res.locals.csrfToken = () => 'tok'; next(); });
  const asked = [];
  const routines = { getProducts: async (id, p) => { asked.push([id, p]); return rows[p]; } };
  app.use('/routines', createRoutinesRouter({ routines, products: { list: async () => [] } }));
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  try { await run(`http://127.0.0.1:${server.address().port}`, asked); } finally { await new Promise((r) => server.close(r)); }
}

test('GET /routines/week renders seven days for req.user.id only, linking to each step; /routines/am still works', async () => {
  await withServer({ am: [row(3, 'Glow Toner', 0b0000001)], pm: [] }, async (base, asked) => {
    const html = await (await fetch(`${base}/routines/week`)).text();
    assert.deepEqual(asked.sort(), [[7, 'am'], [7, 'pm']]);
    assert.equal((html.match(/data-day="/g) || []).length, 7);
    assert.match(html, /<li class="week__day" data-day="mon">[^]*href="\/routines\/am#step-am-3">Glow Toner/);
    assert.equal((html.match(/Glow Toner/g) || []).length, 1, 'only Monday');
    assert.match(html, /<script src="\/week\.js">/);
    assert.equal((await fetch(`${base}/routines/am`)).status, 200);
  });
  await withServer({ am: [], pm: [] }, async (base) => {
    assert.match(await (await fetch(`${base}/routines/week`)).text(), /Nothing in your routines yet/);
  });
});
