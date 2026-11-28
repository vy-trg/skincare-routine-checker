// Edit routes with a fake store and a fake user: no database, no app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');
const { createProductsRouter } = require('./products');

async function withServer(user, store, run) {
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
  app.use('/products', createProductsRouter(store));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try { await run(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((resolve) => server.close(resolve)); }
}

const me = { id: 7, email: 'a@b.co' };
function fakeStore() {
  const calls = [];
  const mine = { id: 5, name: 'Night Serum', ingredients_raw: 'Aqua, Retinol', product_type: null };
  return {
    calls,
    list: async () => [mine],
    get: async (userId, id) => { calls.push(['get', userId, id]); return userId === 7 && id === 5 ? mine : null; },
    update: async (userId, id, product) => { calls.push(['update', userId, id, product]); return userId === 7 && id === 5 ? { id, name: product.name } : null; },
  };
}
const post = (fields) => ({ method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });

test('edit page: shows the product with the type guessed from its name when none is stored, scoped to req.user.id', async () => {
  const store = fakeStore();
  await withServer(me, store, async (base) => {
    const res = await fetch(`${base}/products/5/edit`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<h1>Edit Product<\/h1>/);
    assert.match(html, /value="Night Serum"/);
    assert.match(html, /<option value="serum" selected>Serum<\/option>/);
    assert.match(html, /action="\/products\/5"/);
    assert.deepEqual(store.calls, [['get', 7, 5]]);
  });
});

test('edit page: a stored type wins over the guess; someone else\'s id, a missing id and a bad id are all 404', async () => {
  const store = fakeStore();
  const stored = { id: 5, name: 'Night Serum', ingredients_raw: 'Aqua', product_type: 'oil' };
  store.get = async () => stored;
  await withServer(me, store, async (base) => {
    assert.match(await (await fetch(`${base}/products/5/edit`)).text(), /<option value="oil" selected>Oil<\/option>/);
  });
  await withServer({ id: 8, email: 'x@y.co' }, fakeStore(), async (base) => {
    assert.equal((await fetch(`${base}/products/5/edit`)).status, 404);
  });
  await withServer(me, fakeStore(), async (base) => {
    for (const id of ['99', 'abc', '0', '-1', '1.5', '99999999999']) assert.equal((await fetch(`${base}/products/${id}/edit`)).status, 404, id);
  });
});

test('update: validates, saves for req.user.id (never a user id from the body), then redirects to the list', async () => {
  const store = fakeStore();
  await withServer(me, store, async (base) => {
    const res = await fetch(`${base}/products/5`, post({ name: ' New Name ', ingredients: 'Aqua, Niacinamide', type: 'serum', user_id: '1', id: '9' }));
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/products?updated=5');
    assert.deepEqual(store.calls, [['update', 7, 5, { name: 'New Name', ingredients: 'Aqua, Niacinamide', type: 'serum' }]]);
  });
});

test('update: errors show the form again with what was typed, status 400, and nothing is saved', async () => {
  const store = fakeStore();
  await withServer(me, store, async (base) => {
    const res = await fetch(`${base}/products/5`, post({ name: '', ingredients: 'Aqua, Retinol', type: 'nope' }));
    assert.equal(res.status, 400);
    const html = await res.text();
    assert.match(html, /Enter a product name\./);
    assert.match(html, /Choose a product type from the list\./);
    assert.match(html, />Aqua, Retinol<\/textarea>/);
    assert.deepEqual(store.calls, []);
  });
});

test('update: someone else\'s product and a bad id are 404, and the 404 changes nothing', async () => {
  const store = fakeStore();
  await withServer({ id: 8, email: 'x@y.co' }, store, async (base) => {
    assert.equal((await fetch(`${base}/products/5`, post({ name: 'Hijack', ingredients: 'Aqua' }))).status, 404);
  });
  await withServer(me, store, async (base) => {
    assert.equal((await fetch(`${base}/products/abc`, post({ name: 'x', ingredients: 'Aqua' }))).status, 404);
  });
});

test('products list: "Updated <name>" only for one of the user\'s own ids; the type is shown when set', async () => {
  const store = fakeStore();
  store.list = async () => [{ id: 5, name: 'Night Serum', ingredients_raw: 'Aqua', product_type: 'eye-cream' }];
  await withServer(me, store, async (base) => {
    const html = await (await fetch(`${base}/products?updated=5`)).text();
    assert.match(html, /Updated Night Serum\./);
    assert.match(html, /<span class="list__meta">Eye Cream<\/span>/);
    assert.match(html, /href="\/products\/5\/edit"/);
    assert.doesNotMatch(await (await fetch(`${base}/products?updated=77`)).text(), /Updated /);
    assert.doesNotMatch(await (await fetch(`${base}/products?updated=<b>x</b>`)).text(), /Updated /);
  });
});
