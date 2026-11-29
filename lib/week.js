// The week view: for each day Mon-Sun, which products are used in the Morning and the Evening routine, and how many
// conflict cards apply that day. Pure: it only rearranges what buildRoutinePage already worked out (same order, same
// per-day conflict logic), so nothing here reads or writes anything.
const { DAYS, DAY_LABELS } = require('./schedule');

const FULL_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

// page: the result of buildRoutinePage (panels for am and pm).
function buildWeek(page) {
  const panels = page && Array.isArray(page.panels) ? page.panels : [];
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
          .filter((item) => item.days & (1 << i))
          .map((item) => ({ id: item.id, name: item.name, category: item.mainCategory, typeName: item.typeName })),
        conflicts: warnings.length === 0 ? null : {
          count: warnings.length,
          text: `${warnings.length} ${warnings.length === 1 ? 'combination' : 'combinations'} to watch`,
          // One card: straight to it. Several: to the Conflicts heading of that routine.
          href: `/routines/${panel.period}#${warnings.length === 1 ? warnings[0].id : `conflicts-${panel.period}`}`,
        },
      };
    }),
  }));
  return { days, empty: days.every((d) => d.periods.every((p) => p.products.length === 0)) };
}

module.exports = { buildWeek, FULL_NAMES };
