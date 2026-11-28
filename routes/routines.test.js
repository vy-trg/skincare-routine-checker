// The routines router with fake stores and a fake logged-in user: no database, no app.js (which needs DATABASE_URL).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');
const { createRoutinesRouter } = require('./routines');

async function withServer(stores, run) {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.use(express.urlencoded({ extended: false })); // like app.js
  app.use((req, res, next) => {
    req.user = { id: 7 };
    req.isAuthenticated = () => true;
    res.locals.currentUser = req.user;
    res.locals.csrfToken = () => 'tok';
    next();
  });
  app.use('/routines', createRoutinesRouter(stores));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const mine = [{ id: 3, name: 'Night Serum', ingredients_raw: 'Aqua, Retinol' }, { id: 4, name: 'Toner', ingredients_raw: 'Aqua' }];
const stores = (inRoutine = []) => ({
  routines: { getProducts: async () => inRoutine, removeItem: async (userId, period, id) => (userId === 7 && id === 3 ? { position: 2 } : null), setDays: async () => false },
  products: { list: async (userId) => (userId === 7 ? mine : []) },
});

test('removing a product redirects back with its id, so the page can say "Removed <name>"', async () => {
  await withServer(stores(), async (base) => {
    const res = await fetch(`${base}/routines/pm/items/3/delete`, { method: 'POST', redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/routines/pm?removed=3&at=2');
    assert.equal((await fetch(`${base}/routines/pm/items/99/delete`, { method: 'POST', redirect: 'manual' })).status, 404);
  });
});

test('the page shows the toast for one of the user\'s own products that is out of the routine, and nothing for other ids', async () => {
  await withServer(stores(), async (base) => {
    const toast = await (await fetch(`${base}/routines/pm?removed=3`)).text();
    assert.match(toast, /Removed Night Serum/);
    assert.match(toast, /name="product_id" value="3"/);
    for (const query of ['?removed=99', '?removed=abc', '?removed=3&removed=4', '']) {
      assert.doesNotMatch(await (await fetch(`${base}/routines/pm${query}`)).text(), /class="toast"/, query);
    }
  });
});

test('no toast while the product is still in that routine', async () => {
  await withServer(stores([mine[0]]), async (base) => {
    assert.doesNotMatch(await (await fetch(`${base}/routines/pm?removed=3`)).text(), /class="toast"/);
  });
});

test('undo: the position comes from the form and is passed on only when it is a plain positive integer', async () => {
  const seen = [];
  const withAdd = { ...stores(), routines: { ...stores().routines, addItem: async (userId, period, id, position) => { seen.push([userId, period, id, position]); return 'added'; } } };
  await withServer(withAdd, async (base) => {
    const post = (body) => fetch(`${base}/routines/pm/items`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    assert.equal((await post('product_id=3&position=2')).headers.get('location'), '/routines/pm');
    await post('product_id=3');
    await post('product_id=3&position=0');
    await post('product_id=3&position=abc');
    await post('product_id=3&position=99999999999');
  });
  assert.deepEqual(seen, [[7, 'pm', 3, 2], [7, 'pm', 3, undefined], [7, 'pm', 3, undefined], [7, 'pm', 3, undefined], [7, 'pm', 3, undefined]]);
});

test('the toast form carries the original position, and the page reads it from ?at=', async () => {
  await withServer(stores(), async (base) => {
    const html = await (await fetch(`${base}/routines/pm?removed=3&at=2`)).text();
    assert.match(html, /name="position" value="2"/);
    assert.doesNotMatch(await (await fetch(`${base}/routines/pm?removed=3&at=junk`)).text(), /name="position"/);
  });
});

const post = (fields) => ({ method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });

test('days: saved for req.user.id with a valid mask, then redirects to that step with a notice', async () => {
  const calls = [];
  const s = { ...stores([mine[0]]) };
  s.routines.setDays = async (...args) => { calls.push(args); return true; };
  await withServer(s, async (base) => {
    const res = await fetch(`${base}/routines/pm/items/3/days`, { ...post({ days: 'mon' }), body: 'days=mon&days=wed&days=fri&user_id=99' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/routines/pm?saved=days#step-pm-3');
    assert.deepEqual(calls, [[7, 'pm', 3, 21]], 'the user id is req.user.id, never from the body');
    assert.match(await (await fetch(`${base}/routines/pm?saved=days`)).text(), /Days saved\./);
    assert.doesNotMatch(await (await fetch(`${base}/routines/pm`)).text(), /Days saved\./);
  });
});

test('days: a product that is not in this routine (missing or someone else\'s) is a 404 and a bad id never reaches the store', async () => {
  const calls = [];
  const s = stores([mine[0]]);
  s.routines.setDays = async (...args) => { calls.push(args); return false; };
  await withServer(s, async (base) => {
    assert.equal((await fetch(`${base}/routines/pm/items/99/days`, post({ days: 'mon' }))).status, 404);
    for (const id of ['abc', '0', '-1', '1.5', '99999999999']) assert.equal((await fetch(`${base}/routines/pm/items/${id}/days`, post({ days: 'mon' }))).status, 404, id);
    assert.equal(calls.length, 1, 'only the well-formed id reached the store');
    assert.equal((await fetch(`${base}/routines/xx/items/3/days`, post({ days: 'mon' }))).status, 404);
  });
});

test('days: no day chosen, or an unknown day, is 400, shows the error at that step with the form open, and saves nothing', async () => {
  const calls = [];
  const s = stores([mine[0]]);
  s.routines.setDays = async (...args) => { calls.push(args); return true; };
  await withServer(s, async (base) => {
    for (const fields of [{}, { days: 'monday' }]) {
      const res = await fetch(`${base}/routines/pm/items/3/days`, post(fields));
      assert.equal(res.status, 400);
      const html = await res.text();
      assert.match(html, /<details class="inside days" open>/);
      assert.match(html, /class="field__error" role="alert">Choose (at least one day|days from Mon to Sun)\./);
    }
    assert.equal(calls.length, 0);
  });
});

test('undo: the days a product had go into the redirect (only when not every day) and back into the Undo form', async () => {
  const s = stores();
  s.routines.removeItem = async () => ({ position: 2, days: 21 });
  await withServer(s, async (base) => {
    const res = await fetch(`${base}/routines/pm/items/3/delete`, { method: 'POST', redirect: 'manual' });
    assert.equal(res.headers.get('location'), '/routines/pm?removed=3&at=2&days=21');
    const html = await (await fetch(`${base}/routines/pm?removed=3&at=2&days=21`)).text();
    assert.match(html, /name="days" value="21"/);
    assert.doesNotMatch(await (await fetch(`${base}/routines/pm?removed=3&at=2`)).text(), /name="days" value=/);
  });
  s.routines.removeItem = async () => ({ position: 2, days: 127 });
  await withServer(s, async (base) => {
    assert.equal((await fetch(`${base}/routines/pm/items/3/delete`, { method: 'POST', redirect: 'manual' })).headers.get('location'), '/routines/pm?removed=3&at=2');
  });
});

test('undo: POST items passes the days to the store; an invalid value is dropped', async () => {
  const calls = [];
  const s = stores();
  s.routines.addItem = async (...args) => { calls.push(args); return 'added'; };
  await withServer(s, async (base) => {
    await fetch(`${base}/routines/pm/items`, post({ product_id: '3', position: '2', days: '21' }));
    await fetch(`${base}/routines/pm/items`, post({ product_id: '3', days: '999' }));
    await fetch(`${base}/routines/pm/items`, post({ product_id: '3' }));
  });
  assert.deepEqual(calls.map((c) => [c[3], c[4]]), [[2, 21], [undefined, 999], [undefined, undefined]]);
});

test('move: goes through moveItem with req.user.id, redirects to the other routine with where it was and its days', async () => {
  const calls = [];
  const s = stores();
  s.routines.moveItem = async (...args) => { calls.push(args); return { position: 2, days: 21, kept: false }; };
  await withServer(s, async (base) => {
    const res = await fetch(`${base}/routines/am/items/3/move`, { ...post({}), body: 'user_id=99' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/routines/pm?moved=3&at=2&days=21');
    assert.deepEqual(calls, [[7, 'am', 'pm', 3]]);
    s.routines.moveItem = async () => ({ position: 1, days: 127, kept: true });
    assert.equal((await fetch(`${base}/routines/pm/items/3/move`, post({}))).headers.get('location'), '/routines/am?moved=3&at=1&kept=1');
  });
});

test('move: not in this routine is a 404; a bad id or period never reaches the store', async () => {
  const calls = [];
  const s = stores();
  s.routines.moveItem = async (...args) => { calls.push(args); return null; };
  await withServer(s, async (base) => {
    assert.equal((await fetch(`${base}/routines/am/items/99/move`, post({}))).status, 404);
    for (const id of ['abc', '0', '-1', '99999999999']) assert.equal((await fetch(`${base}/routines/am/items/${id}/move`, post({}))).status, 404, id);
    assert.equal((await fetch(`${base}/routines/xx/items/3/move`, post({}))).status, 404);
    assert.equal(calls.length, 1);
  });
});

test('the page shows "Moved to Evening" with Undo only for a product that is now in that routine', async () => {
  await withServer(stores([mine[0]]), async (base) => {
    const html = await (await fetch(`${base}/routines/pm?moved=3&at=2&days=21`)).text();
    assert.match(html, /Moved to Evening/);
    assert.match(html, /action="\/routines\/pm\/items\/3\/move-back"/);
    assert.match(html, /name="position" value="2"/);
    assert.match(html, /name="days" value="21"/);
    assert.doesNotMatch(html, /name="kept"/);
    assert.match(await (await fetch(`${base}/routines/pm?moved=3&kept=1`)).text(), /Removed from Morning\. It was already in Evening, so its days here are unchanged[^]*name="kept" value="1"/);
    for (const q of ['?moved=4', '?moved=abc', '']) assert.doesNotMatch(await (await fetch(`${base}/routines/pm${q}`)).text(), /Moved to/, q);
  });
});

test('move-back: puts the product back at its old place with its old days, and removes it here unless it was already here', async () => {
  const calls = [];
  const s = stores();
  s.routines.undoMove = async (...args) => { calls.push(args); return 'added'; };
  s.routines.addItem = s.routines.removeItem = async () => { throw new Error('undo is ONE store call (one transaction), not two'); };
  await withServer(s, async (base) => {
    const res = await fetch(`${base}/routines/pm/items/3/move-back`, post({ position: '2', days: '21' }));
    assert.equal(res.headers.get('location'), '/routines/am');
    assert.deepEqual(calls, [[7, 'pm', 'am', 3, 2, 21, false]]);
    calls.length = 0;
    await fetch(`${base}/routines/pm/items/3/move-back`, post({ position: '2', kept: '1' }));
    assert.deepEqual(calls, [[7, 'pm', 'am', 3, 2, undefined, true]], 'was already in Evening before: only added back to Morning');
    s.routines.undoMove = async () => 'not-found';
    assert.equal((await fetch(`${base}/routines/pm/items/3/move-back`, post({}))).status, 404);
    assert.equal((await fetch(`${base}/routines/pm/items/abc/move-back`, post({}))).status, 404);
  });
});
