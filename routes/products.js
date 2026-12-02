const express = require('express');
const requireLogin = require('../auth/require-login');
const notFound = require('./not-found');
const defaultActives = require('../data/actives.json');
const { parseId, validateProduct } = require('../lib/products');
const { describeProduct } = require('../lib/product-info');
const { typeLabel, typeOptions, guessType, displayType, sortByType, typePrompt, parseType } = require('../lib/product-types');
const { PAO_CHOICES, describePao } = require('../lib/pao');

// store: createProductStore(pool) from db/products.js.
// The user id always comes from req.user.id. Nothing from the request body or URL names a user.
// now: the clock, a parameter so tests can fix the date.
function createProductsRouter(store, actives = defaultActives, now = () => new Date()) {
  const router = express.Router();
  router.use(requireLogin);

  // Actives are worked out here, on every read, and never stored.
  async function render(req, res, status, errors, values) {
    const rows = await store.list(req.user.id);
    // ?saved=<id> only says "Saved <name>" when that id is one of THIS user's products; the name comes from the database.
    const savedId = parseId(req.query.saved);
    const savedRow = savedId === null ? null : rows.find((row) => row.id === savedId);
    const products = rows.map((row) => ({
      id: row.id,
      name: row.name,
      ingredients: row.ingredients_raw,
      info: describeProduct(row.ingredients_raw, actives, row.name),
      typeName: typeLabel(row.product_type),
      typePrompt: typePrompt(row.product_type, row.name),
      type: displayType(row.product_type, row.name),
      pao: describePao({ openedOn: row.opened_on, paoMonths: row.pao_months }, now()),
    }));
    // ?sort=az: A-Z by name. Anything else is the routine order (type order, then newest first). Nothing is remembered.
    const sort = req.query.sort === 'az' ? 'az' : 'routine';
    const ordered = sort === 'az'
      ? [...products].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id - b.id)
      : sortByType(products, (p) => p.type);
    const updatedId = parseId(req.query.updated);
    const updatedRow = updatedId === null ? null : rows.find((row) => row.id === updatedId);
    res.status(status).render('products', {
      title: 'My Products', products: ordered, sort, errors, values, saved: savedRow ? { name: savedRow.name } : null,
      updated: updatedRow ? { name: updatedRow.name } : null, typeOptions: typeOptions(), paoChoices: PAO_CHOICES,
    });
  }

  router.get('/', (req, res) => render(req, res, 200, {}, {}));

  router.post('/', async (req, res) => {
    const { errors, clean } = validateProduct(req.body, now());
    // The home page saves with fetch and asks for JSON; the same form without JavaScript posts normally and gets a redirect.
    const wantsJson = req.accepts(['html', 'json']) === 'json';
    if (Object.keys(errors).length > 0) {
      if (wantsJson) return res.status(400).json({ errors });
      return render(req, res, 400, errors, { name: clean.name, ingredients: clean.ingredients, type: clean.type, openedOn: clean.openedOn, pao: clean.pao });
    }
    const saved = await store.add(req.user.id, clean);
    if (wantsJson) return res.status(201).json({ id: saved.id, name: saved.name });
    res.redirect(`/products?saved=${saved.id}`);
  });

  // Edit: both routes take the product id from the URL and only ever look it up WITH the user id from req.user.id.
  function renderEdit(res, status, id, errors, values) {
    res.status(status).render('product-edit', { title: 'Edit Product', id, errors, values, typeOptions: typeOptions(), paoChoices: PAO_CHOICES });
  }

  router.get('/:id/edit', async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) return notFound(res);
    const row = await store.get(req.user.id, id);
    if (!row) return notFound(res);
    renderEdit(res, 200, id, {}, { name: row.name, ingredients: row.ingredients_raw, type: row.product_type || guessType(row.name) || '', openedOn: row.opened_on || '', pao: row.pao_months ? String(row.pao_months) : '' });
  });

  router.post('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) return notFound(res);
    const { errors, clean } = validateProduct(req.body, now());
    if (Object.keys(errors).length > 0) return renderEdit(res, 400, id, errors, clean); // what was typed is kept
    const updated = await store.update(req.user.id, id, clean);
    if (!updated) return notFound(res);
    res.redirect(`/products?updated=${updated.id}`);
  });

  // "Looks like a Patch. Change type?": one click sets the type the person was shown. Only a real type from the list, and
  // only for this user's product (a miss is a 404). `from` says where to go back to: the Products page or a routine.
  router.post('/:id/type', async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) return notFound(res);
    const type = parseType(req.body && req.body.type);
    if (type === null || type === 'other') return notFound(res);
    const updated = await store.setType(req.user.id, id, type);
    if (!updated) return notFound(res);
    const from = req.body.from;
    if (from === 'am' || from === 'pm') return res.redirect(`/routines/${from}#step-${from}-${updated.id}`);
    res.redirect(`/products?updated=${updated.id}`);
  });

  router.post('/:id/delete', async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) return notFound(res);
    const removed = await store.remove(req.user.id, id);
    if (!removed) return notFound(res); // missing, or someone else's: same answer
    res.redirect('/products');
  });

  return router;
}

module.exports = { createProductsRouter };
