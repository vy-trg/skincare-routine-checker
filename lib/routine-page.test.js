// Pure-function tests with small fixtures: no database, no Express, no browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const { PRECAUTION_LINE, conflictArea, buildRoutinePage } = require('./routine-page');

const actives = [
  { id: 'retinol', name: 'Retinol', inciAliases: ['Retinol'], category: 'retinoid' },
  { id: 'glycolic-acid', name: 'Glycolic acid', inciAliases: ['Glycolic Acid'], category: 'aha' },
  { id: 'niacinamide', name: 'Niacinamide', inciAliases: ['Niacinamide'], category: 'brightening' },
  { id: 'hyaluronic-acid', name: 'Hyaluronic acid', inciAliases: ['Sodium Hyaluronate'], category: 'hydration-and-barrier' },
];
const rules = [
  { id: 'aha-retinoid', a: 'aha', b: 'retinoid', severity: 'caution', scope: 'same-routine', reason: 'One reason.', sourceUrl: 'https://example.org/x' },
  { id: 'ignored', a: 'aha', b: 'retinoid', severity: 'avoid', scope: 'other-scope', reason: 'Not used.', sourceUrl: 'https://example.org/y' },
];
const row = (id, name, ingredients_raw) => ({ id, name, ingredients_raw });
const everyProduct = [{ id: 1, name: 'Toner' }, { id: 2, name: 'Serum' }, { id: 3, name: 'Cream' }];
const build = (rowsByPeriod, period = 'am', products = everyProduct) =>
  buildRoutinePage({ period, rowsByPeriod, allProducts: products, actives, rules });

test('routine page: always has the AM panel first and the PM panel second, and marks the current one', () => {
  const page = build({ am: [], pm: [] }, 'pm');
  assert.deepEqual(page.panels.map((p) => p.period), ['am', 'pm']);
  assert.deepEqual(page.panels.map((p) => p.isCurrent), [false, true]);
  assert.deepEqual(page.panels.map((p) => p.label), ['Morning Routine', 'Evening Routine']);
  assert.deepEqual(page.panels.map((p) => p.shortLabel), ['Morning', 'Evening']);
});

test('routine page: counts come from the data, not from numbers typed into the page', () => {
  const page = build({ am: [], pm: [] });
  assert.equal(page.knownCount, 4);
  assert.equal(page.ruleCount, 1); // only same-routine rules
});

test('routine page: steps are numbered from 1 in the order of the routine, with actives and main category', () => {
  const { panels } = build({ am: [row(2, 'Two', 'Aqua, Niacinamide, Sodium Hyaluronate'), row(1, 'One', 'Aqua, Glycolic Acid'), row(3, 'Three', 'Aqua')], pm: [] });
  assert.deepEqual(panels[0].items.map((i) => [i.step, i.name, i.mainCategory]), [
    [1, 'Two', 'brightening'], [2, 'One', 'aha'], [3, 'Three', null],
  ]);
  assert.deepEqual(panels[0].items[0].actives.map((a) => a.name), ['Niacinamide', 'Hyaluronic acid']);
  assert.deepEqual(panels[0].items[2].actives, []);
});

test('routine page: each panel offers only the products that are not already in that routine', () => {
  const { panels } = build({ am: [row(1, 'Toner', 'Aqua')], pm: [row(2, 'Serum', 'Aqua'), row(3, 'Cream', 'Aqua')] });
  assert.deepEqual(panels[0].available.map((p) => p.id), [2, 3]);
  assert.deepEqual(panels[1].available.map((p) => p.id), [1]);
  assert.equal(panels[0].hasAnyProduct, true);
  assert.equal(build({ am: [], pm: [] }, 'am', []).panels[0].hasAnyProduct, false);
});

test('routine page: a conflict becomes a card with a short title, the level, the reason and the source', () => {
  const { panels } = build({ am: [], pm: [row(1, 'Toner', 'Aqua, Glycolic Acid'), row(2, 'Serum', 'Aqua, Retinol')] }, 'pm');
  const pm = panels[1];
  assert.equal(pm.warnings.length, 1);
  assert.deepEqual(pm.warnings[0], {
    id: 'conflict-pm-0', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], productIds: [1, 2],
    severity: 'caution', level: 'Use With Care', headline: 'Use at Different Times', pair: ['Glycolic acid', 'Retinol'],
    chips: [{ label: 'Glycolic acid · Toner', href: '#step-pm-1' }, { label: 'Retinol · Serum', href: '#step-pm-2' }], daysText: null,
    title: 'Glycolic acid with Retinol', reason: 'One reason.', sourceUrl: 'https://example.org/x', sourceName: 'example.org',
  });
  assert.equal(pm.precaution, PRECAUTION_LINE);
  assert.equal(pm.conflicts.status, 'conflicts');
  // the other routine is judged on its own
  assert.equal(panels[0].warnings.length, 0);
  assert.equal(panels[0].precaution, null);
});

test('routine page: the precaution is worded as general advice, not as a sourced rule', () => {
  assert.match(PRECAUTION_LINE, /^A common precaution: /);
  assert.match(PRECAUTION_LINE, /patch test changes and introduce one product at a time\.$/);
});

test('routine page: two actives in one product are not flagged, and nothing is claimed about them', () => {
  const { panels } = build({ am: [row(1, 'Combo', 'Glycolic Acid, Retinol')], pm: [] });
  assert.deepEqual(panels[0].warnings, []);
  assert.equal(panels[0].conflicts.status, 'nothing-to-compare');
  assert.equal(panels[0].conflicts.message, 'Add another product to compare.');
});

test('conflict area: the calm card appears only when there were at least two actives to compare', () => {
  const area = conflictArea({ productCount: 2, activeCount: 3, productsWithActives: 2, warnings: [], knownCount: 28, ruleCount: 4 });
  assert.equal(area.status, 'clear');
  assert.equal(area.heading, 'No conflicts found between your products.');
  assert.deepEqual(area.checks, [
    '2 products with known actives were checked',
    'Combinations between different products were compared with our 4 sourced conflict rules',
    'Morning and evening routines are checked separately',
  ]);
  assert.match(area.reminder, /^No warning does not mean this routine suits you\./);
});

test('conflict area: says "rule" for one rule', () => {
  const area = conflictArea({ productCount: 2, activeCount: 2, productsWithActives: 2, warnings: [], knownCount: 28, ruleCount: 1 });
  assert.match(area.checks[1], /our 1 sourced conflict rule$/);
});

test('conflict area: an empty routine hides the section; no "no conflicts" claim for no actives, or one active', () => {
  const none = conflictArea({ productCount: 0, activeCount: 0, warnings: [], knownCount: 28, ruleCount: 4 });
  const zero = conflictArea({ productCount: 2, activeCount: 0, warnings: [], knownCount: 28, ruleCount: 4 });
  const one = conflictArea({ productCount: 2, activeCount: 1, productsWithActives: 2, warnings: [], knownCount: 28, ruleCount: 4 });
  const lone = conflictArea({ productCount: 2, activeCount: 1, productsWithActives: 1, warnings: [], knownCount: 28, ruleCount: 4 });
  assert.equal(none.status, 'empty');
  assert.equal(lone.message, 'Add another product to compare.');
  for (const area of [zero, one, lone]) {
    assert.equal(area.status, 'nothing-to-compare');
    assert.doesNotMatch(area.message, /no conflicts found/i);
    assert.equal(area.heading, undefined);
  }
  assert.match(zero.message, /No known actives were found/);
  assert.match(one.message, /Only one known active/);
});

test('routine page: with real data the claim uses the real counts', () => {
  const page = buildRoutinePage({
    period: 'am',
    rowsByPeriod: { am: [row(1, 'A', 'Niacinamide'), row(2, 'B', 'Sodium Hyaluronate')], pm: [] },
    allProducts: everyProduct,
  });
  const area = page.panels[0].conflicts;
  assert.equal(area.status, 'clear');
  assert.equal(area.heading, 'No conflicts found between your products.');
});

test('routine page: bad input gives two empty panels and never throws', () => {
  for (const bad of [undefined, null, {}, { am: 'x', pm: 5 }]) {
    const page = buildRoutinePage({ period: 'am', rowsByPeriod: bad, allProducts: undefined, actives, rules });
    assert.equal(page.panels.length, 2);
    assert.deepEqual(page.panels.map((p) => p.items.length), [0, 0]);
  }
});

test('routine page: warning copy - caution is "Use With Care" / "Use at Different Times", avoid is "Avoid" / "Don\'t Use Together"', () => {
  const rules = [
    { id: 'x', a: 'aha', b: 'retinoid', severity: 'caution', scope: 'same-routine', reason: 'r', sourceUrl: 'https://example.org/x' },
    { id: 'y', a: 'retinoid', b: 'vitamin-c', severity: 'avoid', scope: 'same-routine', reason: 'r', sourceUrl: 'https://example.org/y' },
  ];
  const page = buildRoutinePage({
    period: 'pm',
    rowsByPeriod: { am: [], pm: [row(1, 'Toner', 'Aqua, Glycolic Acid'), row(2, 'Serum', 'Aqua, Retinol'), row(3, 'C', 'Aqua, Ascorbic Acid')] },
    allProducts: [], actives: require('../data/actives.json'), rules,
  });
  const byLevel = Object.fromEntries(page.panels[1].warnings.map((w) => [w.severity, w]));
  assert.equal(byLevel.caution.level, 'Use With Care');
  assert.equal(byLevel.caution.headline, 'Use at Different Times');
  assert.equal(byLevel.avoid.level, 'Avoid');
  assert.equal(byLevel.avoid.headline, "Don't Use Together");
});

test('watchLine: "N combinations to watch" linking to that routine\'s conflicts, and nothing when there are none', () => {
  const { watchLine } = require('./routine-page');
  assert.deepEqual(watchLine('pm', 2), { count: 2, text: '2 combinations to watch', href: '#conflicts-pm' });
  assert.equal(watchLine('am', 1).text, '1 combination to watch');
  assert.equal(watchLine('am', 0), null);
});

test('removedToast: only a plain id of one of this user\'s products that is no longer in the routine', () => {
  const { removedToast } = require('./routine-page');
  const mine = [{ id: 3, name: 'Serum' }, { id: 4, name: 'Toner' }];
  assert.deepEqual(removedToast('3', mine, []), { id: 3, name: 'Serum', position: null, days: null });
  assert.deepEqual(removedToast('3', mine, [], '2'), { id: 3, name: 'Serum', position: 2, days: null });
  for (const bad of ['0', '-1', 'x', '2.5', ['2'], '99999999999']) assert.equal(removedToast('3', mine, [], bad).position, null, `position ${bad}`);
  assert.equal(removedToast('3', mine, [{ id: 3 }]), null, 'still in the routine: nothing was removed');
  assert.equal(removedToast('99', mine, []), null, 'not this user\'s product');
  for (const bad of [undefined, '', 'abc', '3abc', '-1', '0', ['3'], { id: 3 }, '99999999999']) assert.equal(removedToast(bad, mine, []), null, String(bad));
  assert.equal(removedToast('3', undefined, []), null);
});

test('rules: the salicylic acid + retinoid reason is the short DermNet sentence', () => {
  const rule = require('../data/rules.json').find((r) => r.id === 'salicylic-acid-retinoid');
  assert.equal(rule.reason, 'DermNet advises against using salicylic acid and topical retinoids on the same area unless a doctor recommends it.');
});

test('routine page: steps are sorted by product type at display time, "other" and not set last, positions untouched', () => {
  const r = (id, name, product_type) => ({ id, name, ingredients_raw: 'Aqua', product_type });
  const rows = [r(1, 'Cream', 'moisturiser'), r(2, 'Mystery', null), r(3, 'Wash', 'cleanser'), r(4, 'Serum A', 'serum'), r(5, 'Other', 'other'), r(6, 'Serum B', 'serum')];
  const input = JSON.stringify(rows);
  const { panels } = build({ am: rows, pm: [] });
  assert.deepEqual(panels[0].items.map((i) => [i.step, i.name]), [[1, 'Wash'], [2, 'Serum A'], [3, 'Serum B'], [4, 'Cream'], [5, 'Mystery'], [6, 'Other']]);
  assert.deepEqual(panels[0].items.map((i) => i.typeName), ['Cleanser', 'Serum', 'Serum', 'Moisturiser', '', 'Other']);
  assert.equal(JSON.stringify(rows), input, 'the rows (and their positions) are not changed');
});

test('routine page: a product with no saved type is placed by a guess from its name (display only), flagged as guessed; no guess keeps it last', () => {
  const r = (id, name, product_type) => ({ id, name, ingredients_raw: 'Aqua', product_type });
  const rows = [r(1, 'Daily Sunscreen SPF 50', 'sunscreen'), r(2, 'Plain Moisturiser', null), r(3, 'Mystery', null), r(4, 'Gentle Cleanser', null), r(5, 'Night Cream', 'moisturiser')];
  const input = JSON.stringify(rows);
  const items = build({ am: rows, pm: [] }).panels[0].items;
  assert.deepEqual(items.map((i) => i.name), ['Gentle Cleanser', 'Plain Moisturiser', 'Night Cream', 'Daily Sunscreen SPF 50', 'Mystery']);
  assert.deepEqual(items.map((i) => i.typeGuessed), [true, true, false, false, false]);
  assert.deepEqual(items.map((i) => i.typeName), ['Cleanser', 'Moisturiser', 'Moisturiser', 'Sunscreen', '']);
  assert.equal(JSON.stringify(rows), input, 'nothing is saved or changed: the rows keep product_type null');
});

test('routine page: a saved type always wins over the name, even "other"', () => {
  const r = (id, name, product_type) => ({ id, name, ingredients_raw: 'Aqua', product_type });
  const items = build({ am: [r(1, 'Gentle Cleanser', 'other'), r(2, 'Plain', 'toner')], pm: [] }).panels[0].items;
  assert.deepEqual(items.map((i) => [i.name, i.typeName, i.typeGuessed]), [['Plain', 'Toner', false], ['Gentle Cleanser', 'Other', false]]);
});

test('routine page: the order note says only what the AAD page says and links to it', () => {
  const { orderNote } = build({ am: [], pm: [] });
  assert.equal(orderNote.text, 'The AAD suggests cleansing first, then any treatment, then moisturiser and/or sunscreen. Other steps follow a common order.');
  assert.equal(orderNote.sourceName, 'American Academy of Dermatology');
  assert.match(orderNote.sourceUrl, /^https:\/\/www\.aad\.org\/.*apply-skin-care-certain-order$/);
});

test('routine page: conflict chips list every product an active comes from, linking to that step in the same routine', () => {
  const { panels } = build({ am: [], pm: [row(1, 'Peel A', 'Aqua, Glycolic Acid'), row(2, 'Peel B', 'Aqua, Glycolic Acid'), row(3, 'Night Serum', 'Aqua, Retinol')] }, 'pm');
  assert.deepEqual(panels[1].warnings[0].chips, [
    { label: 'Glycolic acid · Peel A', href: '#step-pm-1' },
    { label: 'Glycolic acid · Peel B', href: '#step-pm-2' },
    { label: 'Retinol · Night Serum', href: '#step-pm-3' },
  ]);
});

test('routine page: suggestions are split in two lists; No Set Time products are only in the second; evening-only not in Morning', () => {
  const products = [
    { id: 1, name: 'Toner', ingredients_raw: 'Aqua, Glycolic Acid' },
    { id: 2, name: 'Serum', ingredients_raw: 'Aqua, Niacinamide' },
    { id: 3, name: 'Plain', ingredients_raw: 'Aqua' },
  ];
  const full = buildRoutinePage({ period: 'pm', rowsByPeriod: { am: [], pm: [] }, allProducts: products });
  const [am, pm] = full.panels;
  assert.deepEqual(pm.suggested.map((i) => i.name), ['Toner']);
  assert.deepEqual(pm.unsure.map((i) => i.name), ['Serum', 'Plain']);
  assert.deepEqual(am.suggested, [], 'an evening suggestion is not offered for Morning');
  assert.deepEqual(am.unsure.map((i) => i.name), ['Serum', 'Plain']);
});

test('routine page: a product in both routines is flagged on both steps and nowhere else', () => {
  const { BOTH_ROUTINES_NOTE } = require('./routine-page');
  const page = build({ am: [row(1, 'Toner', 'Aqua'), row(2, 'Serum', 'Aqua')], pm: [row(1, 'Toner', 'Aqua'), row(3, 'Cream', 'Aqua')] });
  assert.deepEqual(page.panels.map((p) => p.items.map((i) => [i.name, i.inBoth])), [[['Toner', true], ['Serum', false]], [['Toner', true], ['Cream', false]]]);
  assert.equal(BOTH_ROUTINES_NOTE, 'This product is in both routines. Check the label for how often to use it.');
  assert.equal(page.bothNote, BOTH_ROUTINES_NOTE);
});

test('removedToast: the days to put back are a valid mask or nothing', () => {
  const { removedToast } = require('./routine-page');
  const mine = [{ id: 3, name: 'Serum' }];
  assert.equal(removedToast('3', mine, [], '2', '21').days, 21);
  for (const bad of ['0', '128', 'x', '1.5', ['21'], undefined]) assert.equal(removedToast('3', mine, [], '2', bad).days, null, String(bad));
});

const withDays = (id, name, ingredients, days) => ({ id, name, ingredients_raw: ingredients, days });

test('routine page: every item shows its days; no days stored means every day', () => {
  const page = build({ am: [], pm: [withDays(1, 'A', 'Aqua', 21), row(2, 'B', 'Aqua')] }, 'pm');
  const [a, b] = page.panels[1].items;
  assert.equal(a.daysText, 'Mon, Wed, Fri');
  assert.deepEqual(a.dayChecks.filter((d) => d.checked).map((d) => d.day), ['mon', 'wed', 'fri']);
  assert.equal(a.dayChecks.length, 7);
  assert.equal(b.daysText, 'Every day');
  assert.ok(b.dayChecks.every((d) => d.checked));
});

test('per-day conflicts: retinol on Mon/Wed/Fri and glycolic acid on Tue/Thu never meet, so there is no warning', () => {
  const { panels } = build({ am: [], pm: [withDays(1, 'Peel', 'Aqua, Glycolic Acid', 2 + 8), withDays(2, 'Night Serum', 'Aqua, Retinol', 1 + 4 + 16)] }, 'pm');
  assert.equal(panels[1].warnings.length, 0);
  assert.equal(panels[1].conflicts.status, 'clear');
});

test('per-day conflicts: the warning says on which days both are used, and lists only the products involved on those days', () => {
  const { panels } = build({ am: [], pm: [
    withDays(1, 'Peel', 'Aqua, Glycolic Acid', 1 + 2),
    withDays(2, 'Night Serum', 'Aqua, Retinol', 1 + 4),
    withDays(3, 'Other Retinol', 'Aqua, Retinol', 64), // Sunday only: never with the peel
  ] }, 'pm');
  const [warning] = panels[1].warnings;
  assert.equal(panels[1].warnings.length, 1);
  assert.equal(warning.daysText, 'Used together on: Mon');
  assert.deepEqual(warning.chips.map((c) => c.label), ['Glycolic acid · Peel', 'Retinol · Night Serum']);
});

test('per-day conflicts: an active in two products on different days gives one warning with the days merged', () => {
  const { panels } = build({ am: [], pm: [
    withDays(1, 'Peel', 'Aqua, Glycolic Acid', 127),
    withDays(2, 'Serum A', 'Aqua, Retinol', 1),
    withDays(3, 'Serum B', 'Aqua, Retinol', 4),
  ] }, 'pm');
  assert.equal(panels[1].warnings.length, 1);
  assert.equal(panels[1].warnings[0].daysText, 'Used together on: Mon, Wed');
  assert.equal(panels[1].warnings[0].chips.length, 3);
});

test('per-day conflicts: with every product every day nothing changes (no days line on the card)', () => {
  const { panels } = build({ am: [], pm: [row(1, 'Peel', 'Aqua, Glycolic Acid'), row(2, 'Serum', 'Aqua, Retinol')] }, 'pm');
  assert.equal(panels[1].warnings[0].daysText, null);
});

const morningActives = [{ id: 'sunny', name: 'Sunny', category: 'brightening', inciAliases: ['Sunny'], summary: 's.', sourceUrl: 'https://dermnetnz.org/x', timing: 'morning', timingSourceUrl: 'https://dermnetnz.org/x', timingReason: 'DermNet says use in the morning.', priority: 1 }];

test('move: a sourced evening suggestion in Morning gets the note and a Move to Evening button; nothing otherwise', () => {
  const { moveFor } = require('./routine-page');
  assert.deepEqual(moveFor('am', 'evening'), { to: 'pm', toLabel: 'Evening', text: 'Suggested: Evening. This product is in your Morning routine.', button: 'Move to Evening', label: 'Move to Evening' });
  assert.equal(moveFor('am', 'evening', true).button, 'Remove from Morning (already in Evening)', 'already in the other routine: nothing to move, so the button removes it here');
  assert.equal(moveFor('pm', 'morning', true).button, 'Remove from Evening (already in Morning)');
  assert.equal(moveFor('am', 'either', true), null, 'no source: still nothing');
  assert.equal(moveFor('pm', 'evening', true), null);
  assert.equal(moveFor('pm', 'evening'), null, 'already where it is suggested');
  assert.equal(moveFor('am', 'either'), null, 'no source, no suggestion');
  assert.equal(moveFor('pm', 'morning').button, 'Move to Morning');
  assert.equal(moveFor('am', 'morning'), null);
  assert.equal(moveFor('am', undefined), null);
});

// The real actives and rules (lactic acid, salicylic acid, DermNet times), for tests that need them.
const real = (rowsByPeriod, period = 'am') => buildRoutinePage({ period, rowsByPeriod, allProducts: everyProduct });

test('move: on the page it follows the sourced time of the product (glycolic acid is evening-only on DermNet)', () => {
  const page = real({ am: [row(1, 'Toner', 'Aqua, Glycolic Acid'), row(2, 'Serum', 'Aqua, Niacinamide')], pm: [row(1, 'Toner', 'Aqua, Glycolic Acid')] }, 'am');
  const [am, pm] = page.panels;
  assert.equal(am.items[0].move.button, 'Remove from Morning (already in Evening)', 'Toner is in both routines');
  assert.equal(am.items[1].move, null, 'No Set Time');
  assert.equal(pm.items[0].move, null, 'it is where the source suggests');
  const onlyMorning = real({ am: [row(1, 'Toner', 'Aqua, Glycolic Acid')], pm: [] }, 'am');
  assert.equal(onlyMorning.panels[0].items[0].move.button, 'Move to Evening');
  const morning = buildRoutinePage({ period: 'pm', rowsByPeriod: { am: [], pm: [row(1, 'Sun Serum', 'Aqua, Sunny')] }, allProducts: [], actives: morningActives });
  assert.equal(morning.panels[1].items[0].move.text, 'Suggested: Morning. This product is in your Evening routine.');
});

test('move: the text never says a product suits both routines', () => {
  const { moveFor } = require('./routine-page');
  for (const [p, k] of [['am', 'evening'], ['pm', 'morning']]) for (const also of [false, true]) assert.doesNotMatch(JSON.stringify(moveFor(p, k, also)), /\b(safe|both|either|any time)\b/i);
});

test('movedToast: only a product that is now in this routine, name from the rows; at/days/kept are plain values', () => {
  const { movedToast } = require('./routine-page');
  const rows = [{ id: 3, name: 'Serum' }];
  assert.deepEqual(movedToast('3', rows, '2', '21', '1'), { id: 3, name: 'Serum', position: 2, days: 21, kept: true });
  assert.deepEqual(movedToast('3', rows), { id: 3, name: 'Serum', position: null, days: null, kept: false });
  for (const bad of [undefined, '', 'abc', '4', '3abc', '0', ['3']]) assert.equal(movedToast(bad, rows), null, String(bad));
  assert.equal(movedToast('3', undefined), null);
  assert.equal(movedToast('3', rows, 'x', '999', 'yes').days, null);
  assert.equal(movedToast('3', rows, 'x', '999', 'yes').kept, false);
});

test('merged conflicts: the same rule, products and days become one card with the actives listed per product', () => {
  const { panels } = real({ am: [], pm: [row(1, 'Acid Peel Pads', 'Aqua, Lactic Acid, Glycolic Acid'), row(2, 'Night Serum', 'Aqua, Retinol')] }, 'pm');
  assert.equal(panels[1].warnings.length, 1);
  const [card] = panels[1].warnings;
  assert.deepEqual(card.chips, [
    { label: 'Glycolic acid, Lactic acid · Acid Peel Pads', href: '#step-pm-1' },
    { label: 'Retinol · Night Serum', href: '#step-pm-2' },
  ]);
  assert.equal(card.title, 'Glycolic acid, Lactic acid with Retinol');
  assert.deepEqual(card.pair, ['Glycolic acid, Lactic acid', 'Retinol']);
  assert.equal(panels[1].watch.text, '1 combination to watch');
});

test('merged conflicts: different products, different days or a different rule stay separate cards', () => {
  // two different products hold the AHAs: not the same products, so two cards
  const separate = real({ am: [], pm: [row(1, 'Peel A', 'Aqua, Glycolic Acid'), row(2, 'Peel B', 'Aqua, Lactic Acid'), row(3, 'Night Serum', 'Aqua, Retinol')] }, 'pm');
  assert.equal(separate.panels[1].warnings.length, 2, 'different products hold the two AHAs: two cards');
  const split = real({ am: [], pm: [
    withDays(1, 'Peel A', 'Aqua, Glycolic Acid', 1), withDays(2, 'Peel B', 'Aqua, Lactic Acid', 2),
    withDays(3, 'Serum', 'Aqua, Retinol', 3),
  ] }, 'pm');
  assert.equal(split.panels[1].warnings.length, 2, 'Mon and Tue are different days with different products');
  assert.deepEqual(split.panels[1].warnings.map((w) => w.daysText).sort(), ['Used together on: Mon', 'Used together on: Tue']);
  // a different rule (salicylic acid + retinoid) is its own card
  const rules = real({ am: [], pm: [row(1, 'Mix', 'Aqua, Glycolic Acid, Salicylic Acid'), row(2, 'Night Serum', 'Aqua, Retinol')] }, 'pm');
  assert.equal(rules.panels[1].warnings.length, 2);
});

test('merged conflicts: a single pair looks like before', () => {
  const { panels } = real({ am: [], pm: [row(1, 'Toner', 'Aqua, Glycolic Acid'), row(2, 'Serum', 'Aqua, Retinol')] }, 'pm');
  assert.equal(panels[1].warnings[0].title, 'Glycolic acid with Retinol');
  assert.equal(panels[1].warnings[0].chips.length, 2);
});
