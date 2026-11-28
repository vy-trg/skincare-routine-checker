const express = require('express');
const requireLogin = require('../auth/require-login');
const notFound = require('./not-found');
const defaultActives = require('../data/actives.json');
const { findActives } = require('../lib/ingredients');
const { parseId, validateProduct } = require('../lib/products');

// store: createProductStore(pool) from db/products.js.
// The user id always comes from req.user.id. Nothing from the request body or URL names a user.
function createProductsRouter(store, actives = defaultActives) {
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
      actives: findActives(row.ingredients_raw, actives).map((active) => active.name),
    }));
    res.status(status).render('products', {
      title: 'My Products', products, errors, values, saved: savedRow ? { name: savedRow.name } : null,
    });
  }

  router.get('/', (req, res) => render(req, res, 200, {}, {}));

  router.post('/', async (req, res) => {
    const { errors, clean } = validateProduct(req.body);
    // The home page saves with fetch and asks for JSON; the same form without JavaScript posts normally and gets a redirect.
    const wantsJson = req.accepts(['html', 'json']) === 'json';
    if (Object.keys(errors).length > 0) {
      if (wantsJson) return res.status(400).json({ errors });
      return render(req, res, 400, errors, { name: clean.name, ingredients: clean.ingredients });
    }
    const saved = await store.add(req.user.id, clean);
    if (wantsJson) return res.status(201).json({ id: saved.id, name: saved.name });
    res.redirect(`/products?saved=${saved.id}`);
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
