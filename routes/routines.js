const express = require('express');
const requireLogin = require('../auth/require-login');
const notFound = require('./not-found');
const { parseId, parsePeriod } = require('../lib/products');
const { LABELS, buildRoutinePage, removedToast, movedToast } = require('../lib/routine-page');
const { parseDays, isValidMask } = require('../lib/schedule');
const { buildWeek, parseDay } = require('../lib/week');

// stores.routines: createRoutineStore(pool); stores.products: createProductStore(pool).
// A routine is never named by an id from the request: it is "this user's AM/PM routine".
function createRoutinesRouter({ routines, products }) {
  const router = express.Router();
  router.use(requireLogin);

  // extra: { status, daysError: { id, message } } when the days form was refused.
  async function renderRoutine(req, res, period, extra = {}) {
    // Both routines are read: wide screens show AM and PM side by side. Every query is for this user only.
    const [am, pm, allProducts] = await Promise.all([
      routines.getProducts(req.user.id, 'am'),
      routines.getProducts(req.user.id, 'pm'),
      products.list(req.user.id),
    ]);

    res.status(extra.status || 200).render('routine', {
      title: LABELS[period],
      period,
      page: buildRoutinePage({ period, rowsByPeriod: { am, pm }, allProducts }),
      removed: removedToast(req.query.removed, allProducts, period === 'am' ? am : pm, req.query.at, req.query.days),
      moved: movedToast(req.query.moved, period === 'am' ? am : pm, req.query.at, req.query.days, req.query.kept),
      savedDays: req.query.saved === 'days',
      daysError: extra.daysError || null,
    });
  }

  // The week at a glance: which products are used on which day. Registered before /:period so "week" is not a period.
  router.get('/week', async (req, res) => {
    const [am, pm] = await Promise.all([routines.getProducts(req.user.id, 'am'), routines.getProducts(req.user.id, 'pm')]);
    res.render('week', { title: 'Your Week', week: buildWeek(buildRoutinePage({ period: 'am', rowsByPeriod: { am, pm }, allProducts: [] }), parseDay(req.query.day)) });
  });

  router.get('/:period', async (req, res, next) => {
    const period = parsePeriod(req.params.period);
    if (period === null) return next(); // unknown period: falls through to the normal 404
    await renderRoutine(req, res, period);
  });

  router.post('/:period/items', async (req, res, next) => {
    const period = parsePeriod(req.params.period);
    if (period === null) return next();
    const productId = parseId(req.body && req.body.product_id);
    if (productId === null) return notFound(res);

    // Only an undo sends a position (where the product was). Anything that is not a plain positive integer means "at the end".
    const days = parseId(req.body && req.body.days); // Undo only: the days the product had; invalid means every day
    const result = await routines.addItem(req.user.id, period, productId, parseId(req.body && req.body.position) ?? undefined, days ?? undefined);
    if (result === 'not-found') return notFound(res); // missing, or someone else's product
    if (req.accepts(['html', 'json']) === 'json') return res.json({ period, result }); // the home page's toast buttons
    res.redirect(`/routines/${period}`); // 'already' is fine too: adding twice changes nothing
  });

  router.post('/:period/items/:productId/delete', async (req, res, next) => {
    const period = parsePeriod(req.params.period);
    if (period === null) return next();
    const productId = parseId(req.params.productId);
    if (productId === null) return notFound(res);

    const removed = await routines.removeItem(req.user.id, period, productId);
    if (!removed) return notFound(res);
    // The id only lets the page say "Removed <name>" with an Undo; the page checks it belongs to this user.
    const at = removed.position === null ? '' : `&at=${removed.position}`;
    const days = !isValidMask(removed.days) || removed.days === 127 ? '' : `&days=${removed.days}`;
    res.redirect(`/routines/${period}?removed=${productId}${at}${days}`);
  });

  const other = (period) => (period === 'am' ? 'pm' : 'am');

  // Move to the other routine: removed here, added there (one statement, ownership by req.user.id) with the same days.
  router.post('/:period/items/:productId/move', async (req, res, next) => {
    const period = parsePeriod(req.params.period);
    if (period === null) return next();
    const productId = parseId(req.params.productId);
    if (productId === null) return notFound(res);

    const to = other(period);
    const moved = await routines.moveItem(req.user.id, period, to, productId);
    if (!moved) return notFound(res); // not in this user's routine
    const at = moved.position === null ? '' : `&at=${moved.position}`; // where it was here, for Undo
    const days = !isValidMask(moved.days) || moved.days === 127 ? '' : `&days=${moved.days}`;
    res.redirect(`/routines/${to}?moved=${productId}${at}${days}${moved.kept ? '&kept=1' : ''}`);
  });

  // Undo of a move (one transaction). :period is where the product is now; it goes back to the other routine at its old
  // place with its old days, and is removed here unless it was already here before the move (kept).
  router.post('/:period/items/:productId/move-back', async (req, res, next) => {
    const period = parsePeriod(req.params.period);
    if (period === null) return next();
    const productId = parseId(req.params.productId);
    if (productId === null) return notFound(res);

    const back = other(period);
    const days = parseId(req.body && req.body.days);
    const kept = Boolean(req.body && req.body.kept === '1');
    // One transaction: back in the other routine and out of this one, or nothing at all.
    const result = await routines.undoMove(req.user.id, period, back, productId, parseId(req.body && req.body.position) ?? undefined, days ?? undefined, kept);
    if (result === 'not-found') return notFound(res);
    res.redirect(`/routines/${back}`);
  });

  // The days a product is used in this routine. Only the person changes them; nothing here ever suggests days.
  router.post('/:period/items/:productId/days', async (req, res, next) => {
    const period = parsePeriod(req.params.period);
    if (period === null) return next();
    const productId = parseId(req.params.productId);
    if (productId === null) return notFound(res);

    const parsed = parseDays(req.body);
    if (parsed.error) return renderRoutine(req, res, period, { status: 400, daysError: { id: productId, message: parsed.error } });
    const saved = await routines.setDays(req.user.id, period, productId, parsed.mask);
    if (!saved) return notFound(res); // not in this user's routine
    res.redirect(`/routines/${period}?saved=days#step-${period}-${productId}`);
  });

  return router;
}

module.exports = { createRoutinesRouter };
