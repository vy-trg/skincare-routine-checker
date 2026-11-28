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
  routines: { getProducts: async () => inRoutine, removeItem: async (userId, period, id) => (userId === 7 && id === 3 ? { position: 2 } : null) },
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
