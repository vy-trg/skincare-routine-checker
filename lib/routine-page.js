// Everything the routine page shows, worked out in one pure function (no database, no Express), so the
// wording and the edge cases can be tested. routes/routines.js fetches the rows; the view only prints.
const defaultActives = require('../data/actives.json');
const defaultRules = require('../data/rules.json');
const { summarizeRoutine } = require('./routine-summary');
const { sourceName } = require('./sources');
const { parseId } = require('./products');
const { describeProduct } = require('./product-info');
const { DAYS, DAY_LABELS, EVERY_DAY, isValidMask, describeDays } = require('./schedule');
const { typeLabel, sortByType, parseType, guessType, typePrompt } = require('./product-types');
const { describePao } = require('./pao');

const PERIODS = ['am', 'pm'];
const LABELS = { am: 'Morning Routine', pm: 'Evening Routine' };
const SHORT_LABELS = { am: 'Morning', pm: 'Evening' };

// General advice, not a rule from a source: it is worded as a common precaution on purpose.
const BOTH_ROUTINES_NOTE = 'This product is in both routines. Check the label for how often to use it.';
// Written by the page, never claims a product is fine in both routines.
const PRECAUTION_LINE = 'A common precaution: patch test changes and introduce one product at a time.';
const SEVERITY_LABELS = { avoid: 'Avoid', caution: 'Use With Care' };
// The handwritten title of a warning card.
const HEADLINES = { avoid: "Don't Use Together", caution: 'Use at Different Times' };

// The one source for the order of the steps: it only says cleanse, then treatment, then moisturiser and/or sunscreen.
const ORDER_SOURCE_URL = 'https://www.aad.org/public/everyday-care/skin-care-basics/care/apply-skin-care-certain-order';
const ORDER_NOTE = 'The AAD suggests cleansing first, then any treatment, then moisturiser and/or sunscreen. Other steps follow a common order.';

// The type used to place a product: the saved one, or (display only, never saved) a guess from its name.
// `guessed` is true only when there is no saved type and the name gave a guess.
function placeholderType(row) {
  const saved = parseType(row && row.product_type);
  if (saved) return { type: saved, guessed: false };
  const guess = guessType(row && row.name);
  return { type: guess, guessed: guess !== null };
}

const plural = (n, one, many) => (n === 1 ? one : many);

// The line under a routine heading that jumps to its warnings; null (so nothing is shown) when there are none.
function watchLine(period, count) {
  if (count === 0) return null;
  return { count, text: `${count} ${plural(count, 'combination', 'combinations')} to watch`, href: `#conflicts-${period}` };
}

// The "Removed <product>" toast after a remove. removedParam is the raw ?removed= value. It is believed only when it
// is a plain id of one of THIS user's products (allProducts is already filtered by user) that is no longer in the
// routine, so a made-up or someone else's id shows nothing and no name is ever taken from the URL.
// A product whose SOURCED suggested time is the other period: a note and a Move button. Nothing for "No Set Time"
// (no source, no suggestion) and nothing when the suggestion matches this routine.
// `alsoInOther`: the product is already in the other routine, so there is nothing to move: the button removes it here.
function moveFor(period, timingKey, alsoInOther) {
  const target = period === 'am' && timingKey === 'evening' ? 'pm' : period === 'pm' && timingKey === 'morning' ? 'am' : null;
  if (!target) return null;
  const text = `Suggested: ${SHORT_LABELS[target]}. This product is in your ${SHORT_LABELS[period]} routine.`;
  if (alsoInOther) return { to: target, toLabel: SHORT_LABELS[target], text, button: `Remove from ${SHORT_LABELS[period]} (already in ${SHORT_LABELS[target]})`, label: `Remove from ${SHORT_LABELS[period]} (already in ${SHORT_LABELS[target]})` };
  return { to: target, toLabel: SHORT_LABELS[target], text, button: `Move to ${SHORT_LABELS[target]}`, label: `Move to ${SHORT_LABELS[target]}` };
}

// The "Moved to <period>" toast: only for a product that is now in this routine (the name comes from the rows, not the
// URL). position/days are where it was and what it had in the other routine, for Undo; kept = it was already here.
function movedToast(movedParam, rows, atParam, daysParam, keptParam) {
  const id = parseId(movedParam);
  if (id === null || !Array.isArray(rows)) return null;
  const row = rows.find((r) => r && r.id === id);
  if (!row) return null;
  const days = parseId(daysParam);
  return { id: row.id, name: row.name, position: parseId(atParam), days: isValidMask(days) ? days : null, kept: keptParam === '1' };
}

function removedToast(removedParam, allProducts, rows, atParam, daysParam) {
  const id = parseId(removedParam);
  if (id === null || !Array.isArray(allProducts)) return null;
  if (Array.isArray(rows) && rows.some((row) => row.id === id)) return null;
  const product = allProducts.find((p) => p && p.id === id);
  // position: where it was, for Undo. Anything that is not a plain positive integer means "put it at the end".
  const days = parseId(daysParam);
  return product ? { id: product.id, name: product.name, position: parseId(atParam), days: isValidMask(days) ? days : null } : null;
}

// What the conflict area of one routine shows.
//   'conflicts'          -> warnings are listed
//   'clear'              -> the calm "no conflicts" card (only when there were pairs to compare)
//   'empty'              -> the routine has no products: the whole Conflicts section is hidden
//   'nothing-to-compare' -> no claim is made: fewer than two products hold known actives
function conflictArea({ productCount, activeCount, productsWithActives, warnings, knownCount, ruleCount }) {
  if (warnings.length > 0) return { status: 'conflicts' };
  if (productCount === 0) return { status: 'empty' };
  if (activeCount === 0) {
    return { status: 'nothing-to-compare', message: 'No known actives were found in these products, so there is nothing to compare yet.' };
  }
  // Conflicts are only looked for BETWEEN products, so one product with known actives leaves nothing to compare.
  if (productsWithActives < 2) return { status: 'nothing-to-compare', message: 'Add another product to compare.' };
  if (activeCount < 2) {
    return { status: 'nothing-to-compare', message: 'Only one known active was found in this routine, so there is nothing to compare yet.' };
  }
  return {
    status: 'clear',
    heading: 'No conflicts found between your products.',
    checks: [
      `${productsWithActives} products with known actives were checked`,
      `Combinations between different products were compared with our ${ruleCount} sourced conflict ${plural(ruleCount, 'rule', 'rules')}`,
      'Morning and evening routines are checked separately',
    ],
    reminder: 'No warning does not mean this routine suits you. We only know a limited set of actives and rules.',
  };
}

// Products of the user that are not in this routine and whose suggestion fits it: an evening-only suggestion is
// not offered for Morning (and the other way round); "No Set Time" fits both. Empty list = the block is hidden.
// Two lists: `suggested` (the time comes from a source and fits this routine) and `unsure` (No Set Time: we do not
// know, so the person checks the label). Either list is empty when nothing fits.
function suggestedFor(period, candidates, actives) {
  const wrong = period === 'am' ? 'evening' : 'morning';
  const fitting = candidates
    .map((row) => ({ id: row.id, name: row.name, type: placeholderType(row).type || 'other', info: describeProduct(row.ingredients_raw, actives, row.name) }))
    .filter((item) => item.info.timing.key !== wrong);
  return {
    suggested: fitting.filter((item) => item.info.timing.key !== 'either'),
    unsure: fitting.filter((item) => item.info.timing.key === 'either'),
  };
}

const dayMask = (row) => (isValidMask(row && row.days) ? row.days : EVERY_DAY);
// Conflict cards that share the same rule, the same products and the same days become ONE card: the actives are
// listed per product ("Glycolic acid, Lactic acid · Acid Peel Pads" and "Retinol · Night Serum").
// entries: [{ warning, days, productIds }] from warningsByDay; items: the steps of this routine, in step order.
function mergeWarnings(entries, items, period) {
  const holders = (activeId, productIds) => items.filter((item) => item.actives.some((a) => a.id === activeId) && (productIds === null || productIds.has(item.id)));
  const groups = new Map();
  for (const entry of entries) {
    const involved = new Set([...holders(entry.warning.details[0].id, entry.productIds), ...holders(entry.warning.details[1].id, entry.productIds)].map((item) => item.id));
    const key = [entry.warning.ruleId, entry.days.join(','), [...involved].sort((a, b) => a - b).join(',')].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...entry, involved });
  }
  return [...groups.values()].map((group) => {
    // Two sides: the first pair decides which is which; a later pair is turned round if it lists them the other way.
    const sideA = new Map([[group[0].warning.details[0].id, group[0].warning.details[0].name]]);
    const sideB = new Map([[group[0].warning.details[1].id, group[0].warning.details[1].name]]);
    for (const { warning } of group) {
      let [x, y] = warning.details;
      if (sideA.has(y.id) || sideB.has(x.id)) [x, y] = [y, x];
      sideA.set(x.id, x.name);
      sideB.set(y.id, y.name);
    }
    const names = (side) => [...side.values()].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
    const chipsFor = (side) => items
      .filter((item) => group[0].involved.has(item.id))
      .map((item) => ({ item, own: item.actives.filter((a) => side.has(a.id)).map((a) => a.name).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })) }))
      .filter(({ own }) => own.length > 0)
      .map(({ item, own }) => ({ label: `${own.join(', ')} · ${item.name}`, href: `#step-${period}-${item.id}` }));
    return { warning: group[0].warning, days: group[0].days, productIds: [...group[0].involved].sort((a, b) => a - b), pair: [names(sideA).join(', '), names(sideB).join(', ')], chips: [...chipsFor(sideA), ...chipsFor(sideB)] };
  });
}

const warningKey = (warning) => `${warning.details[0].id}+${warning.details[1].id}`;

// A pair of actives only conflicts on a day when both are used that day. The routine is checked once per day; a
// warning is kept when it holds on at least one day, with those days and the products involved on them.
// `productIds` is null when every product is used every day (then nothing is narrowed down).
function warningsByDay(rows, summary, actives, rules) {
  if (rows.every((row) => dayMask(row) === EVERY_DAY)) {
    return summary.warnings.map((warning) => ({ warning, days: DAYS, productIds: null }));
  }
  const found = new Map();
  DAYS.forEach((day, i) => {
    const onThisDay = rows.filter((row) => dayMask(row) & (1 << i));
    const daily = summarizeRoutine(onThisDay, actives, rules);
    for (const warning of daily.warnings) {
      const entry = found.get(warningKey(warning)) || { days: [], productIds: new Set() };
      entry.days.push(day);
      for (const detail of warning.details) {
        for (const product of daily.products) if (product.actives.some((a) => a.id === detail.id)) entry.productIds.add(product.id);
      }
      found.set(warningKey(warning), entry);
    }
  });
  return summary.warnings.filter((warning) => found.has(warningKey(warning))).map((warning) => ({ warning, ...found.get(warningKey(warning)) }));
}

// rowsByPeriod: { am: [rows], pm: [rows] } as returned by the routine store (id, name, ingredients_raw).
// allProducts: every product of the user ({ id, name }). period: 'am' or 'pm', the one in the URL.
function buildRoutinePage({ period, rowsByPeriod, allProducts, actives = defaultActives, rules = defaultRules, today = new Date() }) {
  const knownCount = actives.length;
  const ruleCount = rules.filter((rule) => rule && rule.scope === 'same-routine').length;
  const everyProduct = Array.isArray(allProducts) ? allProducts : [];

  // Which product ids are in each routine, to spot a product that is in both.
  const idsIn = Object.fromEntries(PERIODS.map((p) => [p, new Set((Array.isArray(rowsByPeriod && rowsByPeriod[p]) ? rowsByPeriod[p] : []).map((row) => row && row.id))]));

  const panels = PERIODS.map((p) => {
    const stored = Array.isArray(rowsByPeriod && rowsByPeriod[p]) ? rowsByPeriod[p] : [];
    // Steps follow the product type (a common order) and, within a type, the stored position. Sorted here, at display
    // time, so the stored positions (and Undo) are not touched.
    const rows = sortByType(stored, (row) => placeholderType(row).type);
    const summary = summarizeRoutine(rows, actives, rules);
    const used = new Set(rows.map((row) => row.id));
    const rowById = new Map(rows.map((row) => [row.id, row]));

    const items = summary.products.map((item, index) => ({
      ...item, step: index + 1, type: placeholderType(rowById.get(item.id)).type || 'other', typeName: typeLabel(placeholderType(rowById.get(item.id)).type), typeGuessed: placeholderType(rowById.get(item.id)).guessed,
      typePrompt: typePrompt(rowById.get(item.id) && rowById.get(item.id).product_type, rowById.get(item.id) && rowById.get(item.id).name),
      inBoth: idsIn.am.has(item.id) && idsIn.pm.has(item.id),
      move: moveFor(p, describeProduct(rowById.get(item.id) && rowById.get(item.id).ingredients_raw, actives).timing.key, idsIn.am.has(item.id) && idsIn.pm.has(item.id)),
      pao: describePao({ openedOn: rowById.get(item.id) && rowById.get(item.id).opened_on, paoMonths: rowById.get(item.id) && rowById.get(item.id).pao_months }, today),
      days: dayMask(rowById.get(item.id)),
      daysText: describeDays(dayMask(rowById.get(item.id))),
      dayChecks: DAYS.map((day, i) => ({ day, label: DAY_LABELS[day], checked: Boolean(dayMask(rowById.get(item.id)) & (1 << i)) })),
      info: describeProduct(rowById.get(item.id) && rowById.get(item.id).ingredients_raw, actives, item.name),
    }));

    // One chip per product with its actives ("Glycolic acid · Glow Toner"), linking to that step in this routine.
    const warnings = mergeWarnings(warningsByDay(rows, summary, actives, rules), items, p).map(({ warning, days, pair, chips, productIds }, index) => ({
      id: `conflict-${p}-${index}`, // the week view links to this card
      days,
      productIds, // the products on the card: the week view tells conflicts of every-day products from the rest
      severity: warning.severity,
      level: SEVERITY_LABELS[warning.severity] || SEVERITY_LABELS.caution,
      headline: HEADLINES[warning.severity] || HEADLINES.caution,
      pair,
      chips,
      // Only when the two are not together every day: "Used together on: Mon, Wed".
      daysText: days.length < DAYS.length ? `Used together on: ${days.map((d) => DAY_LABELS[d]).join(', ')}` : null,
      title: `${pair[0]} with ${pair[1]}`,
      reason: warning.reason,
      sourceUrl: warning.sourceUrl,
      sourceName: sourceName(warning.sourceUrl),
    }));

    return {
      period: p,
      label: LABELS[p],
      shortLabel: SHORT_LABELS[p],
      isCurrent: p === period,
      items,
      available: everyProduct.filter((row) => !used.has(row.id)).map((row) => ({ id: row.id, name: row.name })),
      ...suggestedFor(p, everyProduct.filter((row) => !used.has(row.id)), actives),
      hasAnyProduct: everyProduct.length > 0,
      warnings,
      addLabel: `Add to ${SHORT_LABELS[p]}`,
      watch: watchLine(p, warnings.length),
      precaution: warnings.length > 0 ? PRECAUTION_LINE : null,
      conflicts: conflictArea({
        productCount: summary.products.length,
        activeCount: summary.actives.length,
        productsWithActives: summary.productsWithActives,
        warnings,
        knownCount,
        ruleCount,
      }),
    };
  });

  return { period, panels, knownCount, ruleCount, bothNote: BOTH_ROUTINES_NOTE, orderNote: { text: ORDER_NOTE, sourceUrl: ORDER_SOURCE_URL, sourceName: sourceName(ORDER_SOURCE_URL) } };
}

module.exports = { moveFor, movedToast, mergeWarnings, BOTH_ROUTINES_NOTE, ORDER_NOTE, ORDER_SOURCE_URL, placeholderType, suggestedFor, PERIODS, LABELS, SHORT_LABELS, PRECAUTION_LINE, SEVERITY_LABELS, HEADLINES, watchLine, removedToast, conflictArea, buildRoutinePage };
