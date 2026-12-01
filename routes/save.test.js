// Saving from the home page and the account page, with fake stores and a fake user: no database, no app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');
const { createProductsRouter } = require('./products');
const { createRoutinesRouter } = require('./routines');
const { createAccountRouter } = require('./account');

async function withServer(user, stores, run) {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.use(express.urlencoded({ extended: false }));
  app.use((req, res, next) => {
    req.user = user;
    req.isAuthenticated = () => Boolean(user);
    res.locals.currentUser = user;
    res.locals.csrfToken = () => 'tok';
    next();
  });
  app.use('/products', createProductsRouter(stores.products));
  app.use('/routines', createRoutinesRouter(stores));
  app.use('/account', createAccountRouter({ accounts: stores.accounts }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const me = { id: 7, email: 'a@b.co', display_name: 'Ana', skin_type: 'dry', skin_type_other: null };
function fakeStores() {
  const added = [];
  const routineCalls = [];
  const rows = [{ id: 11, name: 'Mine', ingredients_raw: 'Aqua' }];
  return {
    added, routineCalls,
    accounts: { summary: async () => ({ products: 2, am: 1, pm: 0 }) },
    products: {
      list: async (userId) => (userId === 7 ? rows : [{ id: 99, name: 'Theirs', ingredients_raw: 'Aqua' }]),
      add: async (userId, product) => { added.push({ userId, ...product }); return { id: 12, name: product.name }; },
      remove: async () => false,
    },
    routines: {
      getProducts: async () => [],
      addItem: async (userId, period, productId) => { routineCalls.push({ userId, period, productId }); return productId === 12 ? 'added' : 'not-found'; },
    },
  };
}
const form = (fields) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });
const json = { Accept: 'application/json' };

test('save with fetch: valid -> 201 with the new id and name, saved for the user from req.user, never from the body', async () => {
  const stores = fakeStores();
  await withServer(me, stores, async (base) => {
    const res = await fetch(`${base}/products`, { ...form({ name: '  Night Serum ', ingredients: 'Aqua, Retinol', user_id: '1' }), headers: { ...json, 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.equal(res.status, 201);
    assert.deepEqual(await res.json(), { id: 12, name: 'Night Serum' });
    assert.deepEqual(stores.added, [{ userId: 7, name: 'Night Serum', ingredients: 'Aqua, Retinol', type: '', openedOn: '', pao: '' }]);
  });
});

test('save with fetch: an empty name or a list over 5,000 characters is 400 with the errors and nothing is saved', async () => {
  const stores = fakeStores();
  await withServer(me, stores, async (base) => {
    for (const fields of [{ name: ' ', ingredients: 'Aqua' }, { name: 'x', ingredients: 'a'.repeat(5001) }, { name: 'x'.repeat(101), ingredients: 'Aqua' }]) {
      const res = await fetch(`${base}/products`, { ...form(fields), headers: { ...json, 'Content-Type': 'application/x-www-form-urlencoded' } });
      assert.equal(res.status, 400);
      assert.ok(Object.keys((await res.json()).errors).length > 0);
    }
    assert.equal(stores.added.length, 0);
  });
});

test('save without JavaScript: a normal post redirects to /products?saved=<id>', async () => {
  const stores = fakeStores();
  await withServer(me, stores, async (base) => {
    const res = await fetch(`${base}/products`, { ...form({ name: 'Night Serum', ingredients: 'Aqua, Retinol' }), redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/products?saved=12');
    const bad = await fetch(`${base}/products`, form({ name: '', ingredients: 'Aqua' }));
    assert.equal(bad.status, 400);
    assert.match(await bad.text(), /<form method="post" action="\/products"/); // the page again, with the errors
  });
});

test('the saved message names only one of the user\'s own products, from the database', async () => {
  await withServer(me, fakeStores(), async (base) => {
    assert.match(await (await fetch(`${base}/products?saved=11`)).text(), /Saved Mine\./);
    for (const query of ['?saved=12', '?saved=99', '?saved=abc', '?saved=11&saved=12', '']) {
      assert.doesNotMatch(await (await fetch(`${base}/products${query}`)).text(), /Saved /, query);
    }
  });
});

test('add to a routine from the toast: JSON answer, checks the product is the user\'s', async () => {
  const stores = fakeStores();
  await withServer(me, stores, async (base) => {
    const ok = await fetch(`${base}/routines/am/items`, { ...form({ product_id: '12' }), headers: { ...json, 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { period: 'am', result: 'added' });
    const other = await fetch(`${base}/routines/pm/items`, { ...form({ product_id: '99' }), headers: { ...json, 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.equal(other.status, 404);
    assert.deepEqual(stores.routineCalls.map((c) => c.userId), [7, 7]);
    const plain = await fetch(`${base}/routines/am/items`, { ...form({ product_id: '12' }), redirect: 'manual' });
    assert.equal(plain.status, 302); // without JavaScript the old redirect still happens
  });
});

test('account page: shows the user\'s details; a guest is sent to log in', async () => {
  await withServer(me, fakeStores(), async (base) => {
    const html = await (await fetch(`${base}/account`)).text();
    assert.match(html, /<h1>Your Account<\/h1>/);
    assert.match(html, /Ana/);
    assert.match(html, /a@b\.co/);
    assert.match(html, /<option value="dry" selected>Dry<\/option>/);
    assert.match(html, /2 products saved · Morning routine: 1 step · Evening routine: 0 steps/);
    assert.match(html, /<a href="\/account" aria-current="page">Account<\/a>/);
    assert.doesNotMatch(html, /password_hash/i);
  });
  await withServer(null, fakeStores(), async (base) => {
    const res = await fetch(`${base}/account`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/login');
  });
});

test('account page: Log Out is a POST form with the CSRF token, and the nav no longer has it', async () => {
  await withServer(me, fakeStores(), async (base) => {
    const html = await (await fetch(`${base}/account`)).text();
    const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));
    assert.doesNotMatch(nav, /Log Out/);
    assert.match(html, /<form method="post" action="\/logout" class="account__logout">\s*<input type="hidden" name="_csrf" value="tok">\s*<button type="submit" class="button button--quiet">Log Out<\/button>/);
    assert.deepEqual([...nav.matchAll(/>([^<]+)<\/a>/g)].map((m) => m[1]), ['Home', 'Products', 'Routines', 'Help', 'Account']);
  });
});
