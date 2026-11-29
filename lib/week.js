// The week view: for each day Mon-Sun, which products are used in the Morning and the Evening routine, and how many
// conflict cards apply that day. Pure: it only rearranges what buildRoutinePage already worked out (same order, same
// per-day conflict logic), so nothing here reads or writes anything.
const { DAYS, DAY_LABELS, EVERY_DAY } = require('./schedule');

const FULL_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

const toProduct = (item) => ({ id: item.id, name: item.name, type: item.type || 'other', typeName: item.typeName });

// page: the result of buildRoutinePage (panels for am and pm).
// `everyDay`: products used every day, once per routine. Each day lists only the products with specific days, so a
// product used every day is never repeated seven times; `extra` says whether the day has anything beyond that.
function buildWeek(page) {
  const panels = page && Array.isArray(page.panels) ? page.panels : [];
  const everyDay = panels.map((panel) => ({
    period: panel.period,
    label: panel.shortLabel,
    products: (panel.items || []).filter((item) => item.days === EVERY_DAY).map(toProduct),
  }));
  const days = DAYS.map((day, i) => ({
    day,
    label: DAY_LABELS[day],
    name: FULL_NAMES[day],
    periods: panels.map((panel) => {
      const warnings = (panel.warnings || []).filter((w) => Array.isArray(w.days) && w.days.includes(day));
      return {
        period: panel.period,
        label: panel.shortLabel,
        products: (panel.items || [])
          .filter((item) => item.days !== EVERY_DAY && item.days & (1 << i))
          .map(toProduct),
        conflicts: warnings.length === 0 ? null : {
          count: warnings.length,
          text: `${warnings.length} ${warnings.length === 1 ? 'combination' : 'combinations'} to watch`,
          // One card: straight to it. Several: to the Conflicts heading of that routine.
          href: `/routines/${panel.period}#${warnings.length === 1 ? warnings[0].id : `conflicts-${panel.period}`}`,
        },
      };
    }),
  }));
  days.forEach((d) => { d.extra = d.periods.some((p) => p.products.length > 0); });
  const hasEveryDay = everyDay.some((p) => p.products.length > 0);
  return { everyDay, hasEveryDay, days, empty: !hasEveryDay && !days.some((d) => d.extra) };
}

module.exports = { buildWeek, FULL_NAMES };
