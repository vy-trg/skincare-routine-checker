// "Other Ingredients": common base ingredients (preservatives, thickeners, solvents, silicones, chelators, pH adjusters...)
// recognised by name, with the function(s) CosIng lists for them. They are not actives: no summary, no rules, no marks
// on the list. The data is data/others.json (CosIng, European Commission, CC BY 4.0; each entry links to the CosIng
// detail page that was opened). CosIng does not say whether an ingredient is approved or suits anyone, and neither do we.
const defaultOthers = require('../data/others.json');
const { parseIngredients, matchKey, dropPercent } = require('./ingredients');

const SOURCE_NAME = 'CosIng, European Commission';
const CREDIT = 'CosIng, European Commission (CC BY 4.0)';
const NOTE = 'CosIng is an information database and does not say whether an ingredient is approved or suits you.';
// CosIng lists what an ingredient can do in cosmetics in general; it says nothing about its role in one product.
const FUNCTIONS_NOTE = 'CosIng lists every function an ingredient can have in cosmetics in general, not its role in this product, so a function such as fragrance on citric acid is expected. Functions are shown as CosIng lists them, with the capital letters taken down.';

// Each entry once, in the order it first appears on the label. An item must equal the INCI name CosIng gives (ignoring
// case, hyphens and extra spaces), like the actives: no fuzzy matching, so "Sodium Hydroxide" never matches
// "Sodium Hydroxymethylglycinate". An item written with a slash ("Parfum/Fragrance", "Aqua/Water") is split on the slash
// and each part must equal a name exactly; the whole item is tried first, because some INCI names contain a slash
// themselves ("Ammonium Acryloyldimethyltaurate/VP Copolymer").
function findOthers(text, others = defaultOthers) {
  if (typeof text !== 'string' || !Array.isArray(others)) return [];
  const byKey = new Map();
  for (const entry of others) {
    for (const alias of (entry && entry.inciAliases) || []) {
      const key = matchKey(alias).replace(/\.+$/, ''); // parseIngredients drops trailing dots ("Alcohol Denat.")
      if (key !== '' && !byKey.has(key)) byKey.set(key, entry);
    }
  }
  const found = new Set();
  for (const item of parseIngredients(text)) {
    const lookup = (name) => byKey.get(matchKey(dropPercent(name)).replace(/\.+$/, ''));
    const whole = lookup(item);
    if (whole) {
      found.add(whole);
    } else if (item.includes('/')) {
      for (const part of item.split('/')) {
        const entry = lookup(part);
        if (entry) found.add(entry);
      }
    }
  }
  return [...found];
}

// The fields the API shows: functions exactly as CosIng lists them (upper case, in CosIng's order).
function publicOther({ id, name, functions, sourceUrl }) {
  return { id, name, functions, sourceUrl, sourceName: SOURCE_NAME };
}

module.exports = { SOURCE_NAME, CREDIT, NOTE, FUNCTIONS_NOTE, findOthers, publicOther };
