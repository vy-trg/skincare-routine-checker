const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');
const { buildWeek } = require('./week');
const { dayKey } = require('../public/week');
const { createRoutinesRouter } = require('../routes/routines');

const { buildRoutinePage } = require('./routine-page');
const row = (id, name, days = 127, type = null, ingredients = 'Aqua') => ({ id, name, days, product_type: type, ingredients_raw: ingredients });
const weekOf = (rowsByPeriod, day) => buildWeek(buildRoutinePage({ period: 'am', rowsByPeriod, allProducts: [] }), day);

test('week: every-day products are listed once; each day lists only products with specific days', () => {
  const week = weekOf({ am: [row(1, 'Cleanser'), row(2, 'Peel', 0b0010101)], pm: [row(2, 'Peel', 0b1000000)] });
  assert.deepEqual(week.everyDay.map((p) => p.products.map((x) => x.name)), [['Cleanser'], []]);
  assert.equal(week.hasEveryDay, true);
  assert.deepEqual(week.days.map((d) => d.day), ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
  const names = (d, p) => d.periods[p].products.map((x) => x.name);
  assert.deepEqual(week.days.map((d) => names(d, 0)), [['Peel'], [], ['Peel'], [], ['Peel'], [], []]);
  assert.deepEqual(week.days.map((d) => names(d, 1)), [[], [], [], [], [], [], ['Peel']]);
  assert.deepEqual(week.days.map((d) => d.extra), [true, false, true, false, true, false, true]);
  assert.equal(week.empty, false);
});

test('week: nothing in either routine is empty; bad input does not throw', () => {
  assert.equal(weekOf({ am: [], pm: [] }).empty, true);
  assert.equal(weekOf({}).empty, true);
  assert.equal(buildWeek(undefined).empty, true);
});

test('week: products follow the routine order (a common order by type) and carry their type for the icon', () => {
  const week = weekOf({ am: [row(1, 'Moisturiser', 127, 'moisturiser'), row(2, 'Cleanser', 127, 'cleanser', 'Aqua, Niacinamide')], pm: [] });
  const products = week.everyDay[0].products;
  assert.deepEqual(products.map((p) => p.name), ['Cleanser', 'Moisturiser']);
  assert.deepEqual(products.map((p) => p.type), ['cleanser', 'moisturiser']);
});

test('week: a conflict shows only on the days the two products meet, with a link to that card on the routine page', () => {
  const retinol = row(1, 'Night Serum', 0b0000111, null, 'Aqua, Retinol'); // Mon Tue Wed
  const acid = row(2, 'Peel', 0b0000110, null, 'Aqua, Glycolic Acid'); // Tue Wed
  const week = weekOf({ am: [], pm: [retinol, acid] });
  const conflicts = week.days.map((d) => d.periods[1].conflicts);
  assert.deepEqual(conflicts.map((c) => c && c.count), [null, 1, 1, null, null, null, null]);
  assert.equal(conflicts[1].text, '1 combination to watch');
  assert.match(conflicts[1].href, /^\/routines\/pm#conflict-pm-0$/);
  assert.equal(week.days[1].periods[0].conflicts, null, 'the Morning routine has none');
  const page = buildRoutinePage({ period: 'pm', rowsByPeriod: { am: [], pm: [retinol, acid] }, allProducts: [] });
  assert.equal(page.panels[1].warnings[0].id, 'conflict-pm-0');
});

test('week: conflicts between every-day products appear once, in Every Day, and never on a day card', () => {
  const week = weekOf({ am: [], pm: [row(1, 'A', 127, null, 'Aqua, Retinol'), row(2, 'B', 127, null, 'Aqua, Glycolic Acid'), row(3, 'C', 127, null, 'Aqua, Benzoyl Peroxide')] });
  const pm = week.everyDay[1];
  assert.ok(pm.conflicts.length >= 1);
  assert.match(pm.conflictText, /^\d+ combinations? to watch$/);
  assert.ok(pm.conflicts.every((c) => /^\/routines\/pm#conflict-pm-\d+$/.test(c.href) && c.title));
  assert.ok(week.days.every((d) => d.periods.every((p) => p.conflicts === null)), 'no day card repeats them');
  assert.ok(week.days.every((d) => !d.extra), 'every day says "Same as every day"');
});

test('week: a conflict that exists because of a day-specific product shows on its days only, not in Every Day', () => {
  const week = weekOf({ am: [], pm: [row(1, 'Serum', 127, null, 'Aqua, Retinol'), row(2, 'Peel', 0b0000100, null, 'Aqua, Glycolic Acid')] });
  assert.deepEqual(week.everyDay[1].conflicts, []);
  assert.deepEqual(week.days.map((d) => d.periods[1].conflicts && d.periods[1].conflicts.count), [null, null, 1, null, null, null, null]);
});

test('week: the chosen day lists every-day plus that day\'s products in application order, renumbered, with that day\'s conflicts', () => {
  const rows = { am: [], pm: [row(1, 'Moisturiser', 127, 'moisturiser'), row(2, 'Peel', 0b0000100, 'treatment', 'Aqua, Glycolic Acid'), row(3, 'Cleanser', 127, 'cleanser'), row(4, 'Serum', 127, 'serum', 'Aqua, Retinol')] };
  const wed = weekOf(rows, 'wed').selected;
  assert.equal(wed.name, 'Wednesday');
  assert.deepEqual([wed.prev, wed.next], ['tue', 'thu']);
  assert.deepEqual(wed.periods[1].products.map((p) => p.name), ['Cleanser', 'Serum', 'Peel', 'Moisturiser']);
  assert.equal(wed.periods[1].conflicts.length, 1);
  assert.equal(wed.periods[0].products.length, 0);
  const thu = weekOf(rows, 'thu').selected;
  assert.deepEqual(thu.periods[1].products.map((p) => p.name), ['Cleanser', 'Serum', 'Moisturiser']);
  assert.deepEqual(thu.periods[1].conflicts, []);
});

test('week: the arrows wrap round the week (Mon back is Sun, Sun forward is Mon); a bad or missing day selects nothing', () => {
  assert.deepEqual([weekOf({ am: [], pm: [] }, 'mon').selected.prev, weekOf({ am: [], pm: [] }, 'sun').selected.next], ['sun', 'mon']);
  for (const bad of [undefined, null, 'today', 'MON', 'xx', ['mon'], 5]) assert.equal(weekOf({ am: [], pm: [] }, bad).selected, null, String(bad));
  assert.equal(weekOf({ am: [], pm: [] }, 'sat').picker.filter((d) => d.current).map((d) => d.day).join(), 'sat');
  assert.match(weekOf({ am: [], pm: [] }).planNote, /plan you set, not a record/);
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
    assert.match(html, /<li class="week__day" data-day="mon">[^]*class="week__row" href="\/routines\/am#step-am-3" aria-label="Glow Toner, Toner"[^]*Glow Toner/);
    assert.match(html, /Back to Routines/);
    assert.doesNotMatch(html, /class="seg"/, 'no Morning\/Evening toggle');
    assert.doesNotMatch(html, /id="week-every"/, 'no Every Day section when nothing is used every day');
    assert.match(html, /Nothing planned/);
    assert.match(html, /sun\.svg/);
    assert.equal((html.match(/Glow Toner/g) || []).length, 3, 'only Monday: text, aria-label and title of one row');
    assert.match(html, /<script src="\/week\.js">/);
    assert.equal((await fetch(`${base}/routines/am`)).status, 200);
  });
  await withServer({ am: [], pm: [] }, async (base) => {
    assert.match(await (await fetch(`${base}/routines/week`)).text(), /Nothing in your routines yet/);
  });
});

test('week page: Every Day section lists a daily product once; other days say "Same as every day"; names are clamped but fully labelled', async () => {
  const long = 'A Very Long Product Name That Would Not Fit On Two Lines In A Narrow Week Column';
  await withServer({ am: [row(1, long, 127, 'serum'), row(2, 'Peel', 0b0000001)], pm: [] }, async (base) => {
    const html = await (await fetch(`${base}/routines/week`)).text();
    assert.match(html, /id="week-every"[^]*Every Day/);
    assert.equal((html.match(new RegExp(long, 'g')) || []).length, 3, 'name text, aria-label and title: once in the list, never per day');
    assert.equal((html.match(/Same as every day/g) || []).length, 6, 'Tuesday to Sunday');
    assert.match(html, new RegExp(`aria-label="${long}, Serum"`));
    assert.match(html, /type-serum\.svg/);
  });
});

test('week page: ?day=sat shows that day in full (works without JavaScript); no ?day shows a prompt and the picker links', async () => {
  await withServer({ am: [], pm: [row(1, 'Cleanser', 127, 'cleanser'), row(2, 'Peel', 0b0100000, 'treatment', 'Aqua, Glycolic Acid')] }, async (base) => {
    const sat = await (await fetch(`${base}/routines/week?day=sat`)).text();
    assert.match(sat, /id="week-selected"[^]*Saturday[^]*Cleanser[^]*Peel/);
    assert.match(sat, /aria-current=page[^>]*>Sat</);
    assert.match(sat, /href="\/routines\/week\?day=fri" aria-label="Previous day"/);
    assert.match(sat, /href="\/routines\/week\?day=sun" aria-label="Next day"/);
    assert.match(sat, /plan you set, not a record of what you used/);
    assert.match(sat, /Every Day[^]*Specific Days/);
    const none = await (await fetch(`${base}/routines/week`)).text();
    assert.doesNotMatch(none, /id="week-selected"/);
    assert.match(none, /id="week-choose"/);
    assert.equal((none.match(/data-pick="/g) || []).length, 7);
    assert.doesNotMatch(await (await fetch(`${base}/routines/week?day=nope`)).text(), /id="week-selected"/);
  });
});

test('week.js: with no day chosen it goes to today (replace); with one chosen it only marks today; no list means no redirect', () => {
  const { start } = require('../public/week');
  const today = require('../public/week').dayKey(new Date());
  const make = (ids) => {
    const attrs = {};
    const el = { setAttribute: (k, v) => { attrs[k] = v; } };
    return { attrs, doc: { querySelector: () => el, getElementById: (id) => (ids.includes(id) ? {} : null) } };
  };
  let to = null;
  const loc = { replace: (u) => { to = u; } };
  start(make(['week-choose']).doc, loc);
  assert.equal(to, '/routines/week?day=' + today);
  to = null;
  const chosen = make(['week-selected']);
  start(chosen.doc, loc);
  assert.equal(to, null);
  assert.equal(chosen.attrs['data-today'], 'true');
  start(make([]).doc, loc);
  assert.equal(to, null, 'an empty week has nothing to choose');
});

test('week page: Every Day and Specific Days sit inside one closed "See the Whole Week" disclosure (not shown for an empty week)', async () => {
  await withServer({ am: [], pm: [row(1, 'Cleanser', 127, 'cleanser'), row(2, 'Acid Toner', 2, 'toner')] }, async (base) => {
    const html = await (await fetch(`${base}/routines/week?day=mon`)).text();
    assert.match(html, /<details class="inside week__whole">\s*<summary>See the Whole Week<\/summary>[^]*id="week-every"[^]*Specific Days[^]*<\/details>/);
    assert.doesNotMatch(html, /<details class="inside week__whole" open/);
    assert.ok(html.indexOf('id="week-selected"') < html.indexOf('See the Whole Week'), 'the chosen day comes first');
  });
  await withServer({ am: [], pm: [] }, async (base) => {
    assert.doesNotMatch(await (await fetch(`${base}/routines/week`)).text(), /See the Whole Week/);
  });
  await withServer({ am: [], pm: [row(1, 'Cleanser', 127, 'cleanser')] }, async (base) => {
    assert.doesNotMatch(await (await fetch(`${base}/routines/week`)).text(), /See the Whole Week|week__picker/, 'every day the same: no picker, no whole-week view');
  });
});

test('PAO on the routine step and the day view: "Ends soon" and a passed date show on the step and on the day row, with words', () => {
  const today = new Date(Date.UTC(2026, 11, 2));
  const rows = { am: [], pm: [{ ...row(1, 'Night Serum', 127, 'serum', 'Aqua, Retinol'), opened_on: '2026-06-20', pao_months: 6 }, { ...row(2, 'Old Cream', 127, 'moisturiser'), opened_on: '2025-03-01', pao_months: 6 }, row(3, 'Plain', 127, 'cleanser')] };
  const page = buildRoutinePage({ period: 'pm', rowsByPeriod: rows, allProducts: [], today });
  const byName = Object.fromEntries(page.panels[1].items.map((i) => [i.name, i.pao]));
  assert.equal(byName['Night Serum'].soon, 'Ends soon · 20 Dec 2026');
  assert.equal(byName['Old Cream'].alert, 'The date on the pack has passed. Check the pack.');
  assert.equal(byName.Plain, null);
  const wed = buildWeek(page, 'wed').selected.periods[1].products;
  assert.deepEqual(wed.map((p) => p.pao && p.pao.short), [null, 'Ends soon · 20 Dec 2026', 'The date has passed']);
});
