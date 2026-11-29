// The week view: for each day Mon-Sun, which products are used in the Morning and the Evening routine.
// Pure: rows come from the routine store (already this user's), nothing is read or written here.
const { DAYS, DAY_LABELS, isValidMask } = require('./schedule');
const { typeLabel, sortByType } = require('./product-types');
const { placeholderType } = require('./routine-page');

const FULL_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const PERIODS = [['am', 'Morning'], ['pm', 'Evening']];

function buildWeek(rowsByPeriod) {
  const rowsOf = (p) => (Array.isArray(rowsByPeriod && rowsByPeriod[p]) ? rowsByPeriod[p].filter(Boolean) : []);
  // Same order as the routine page (a common order by product type, then stored position).
  const sorted = Object.fromEntries(PERIODS.map(([p]) => [p, sortByType(rowsOf(p), (row) => placeholderType(row).type)]));
  const days = DAYS.map((day, i) => ({
    day,
    label: DAY_LABELS[day],
    name: FULL_NAMES[day],
    periods: PERIODS.map(([period, label]) => ({
      period,
      label,
      // A bad mask (should not happen: the column is CHECKed) counts as every day rather than hiding the product.
      products: sorted[period]
        .filter((row) => !isValidMask(row.days) || (row.days & (1 << i)))
        .map((row) => ({ id: row.id, name: row.name, typeName: typeLabel(placeholderType(row).type) })),
    })),
  }));
  return { days, empty: days.every((d) => d.periods.every((p) => p.products.length === 0)) };
}

module.exports = { buildWeek, FULL_NAMES };
