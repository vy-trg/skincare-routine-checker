// Turns one routine's products into "which actives are in it" and "which warnings apply".
// Pure function: no database, no Express. Actives are computed here on every read, never stored.
const defaultActives = require('../data/actives.json');
const defaultRules = require('../data/rules.json');
const { findActives } = require('./ingredients');
const { checkRoutine } = require('./rules');

// products: rows like { id, name, ingredients_raw } (all belong to ONE routine, e.g. the AM one).
// Returns:
//   actives:  [{ id, name, category, products: [product names] }], in the order they first appear
//   products: one entry per usable product, in the given order:
//               { id, name, actives: [{ id, name, category }], mainCategory }
//             The actives are in the order of the product's ingredient list. mainCategory is the category of
//             the FIRST one listed (a label is ordered by amount, so it is the first listed, not a measure of
//             strength), or null when the product holds no known active.
//   productsWithActives: the number of products that hold at least one known active
//   warnings: checkRoutine warnings, each with
//               details:       [{ id, name }, { id, name }] for the two actives
//             Only combinations BETWEEN different products are reported: one product holding both actives is
//             not flagged (a product can be formulated for that), and checkRoutine's pair is kept only when some
//             product holds one active and a DIFFERENT product holds the other.
function summarizeRoutine(products, actives = defaultActives, rules = defaultRules) {
  if (!Array.isArray(products) || !Array.isArray(actives)) return { actives: [], warnings: [], products: [] };

  const found = new Map(); // active id -> { id, name, category, products: [] }
  const idsByProduct = []; // one Set of active ids per usable product
  const perProduct = []; // one entry per usable product, for the page

  for (const product of products) {
    if (typeof product !== 'object' || product === null || typeof product.ingredients_raw !== 'string') continue;
    const productName = typeof product.name === 'string' ? product.name : '';
    const ids = new Set();
    const own = [];

    for (const active of findActives(product.ingredients_raw, actives)) {
      ids.add(active.id);
      own.push({ id: active.id, name: active.name, category: active.category });
      if (!found.has(active.id)) {
        found.set(active.id, { id: active.id, name: active.name, category: active.category, products: [] });
      }
      const entry = found.get(active.id);
      if (!entry.products.includes(productName)) entry.products.push(productName);
    }
    idsByProduct.push(ids);
    perProduct.push({ id: product.id, name: productName, actives: own, mainCategory: own.length > 0 ? own[0].category : null });
  }

  const acrossProducts = (x, y) =>
    idsByProduct.some((a, i) => a.has(x) && idsByProduct.some((b, j) => j !== i && b.has(y)));

  const warnings = checkRoutine([...found.keys()], actives, rules)
    .filter((warning) => acrossProducts(warning.actives[0], warning.actives[1]))
    .map((warning) => {
    const [x, y] = warning.actives;
    return {
      ...warning,
      details: [
        { id: x, name: found.get(x).name },
        { id: y, name: found.get(y).name },
      ],
    };
  });

  // How many products hold at least one known active: below two, there is no "between products" to compare.
  const productsWithActives = perProduct.filter((p) => p.actives.length > 0).length;

  return { actives: [...found.values()], warnings, products: perProduct, productsWithActives };
}

module.exports = { summarizeRoutine };
