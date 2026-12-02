// The week view: the plan the person set, never a log of what they used. It shows
//  - one chosen day in full (every-day products plus that day's specific ones, in application order, with that day's conflicts),
//  - an "Every Day" section (products used every day, once, with the conflicts that exist between them alone),
//  - day cards that list only what is specific to that day (products with their own days, and the conflicts that exist
//    because of those products).
// Pure: it only rearranges what buildRoutinePage already worked out (same order, same per-day conflict logic), so
// nothing here reads or writes anything.
const { DAYS, DAY_LABELS, EVERY_DAY, maskToDays, describeDays } = require('./schedule');

const FULL_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const PLAN_NOTE = 'This is the plan you set, not a record of what you used.';
const SAME_NOTE = 'Every day is the same right now. Use Change Days on a routine step to plan different days.';

const toProduct = (item) => ({ id: item.id, name: item.name, type: item.type || 'other', typeName: item.typeName, pao: item.pao || null });
const countText = (n) => `${n} ${n === 1 ? 'combination' : 'combinations'} to watch`;
// One card: straight to it. Several: to the Conflicts heading of that routine.
const hrefFor = (period, list) => `/routines/${period}#${list.length === 1 ? list[0].id : `conflicts-${period}`}`;
const conflictLink = (w, period) => ({ id: w.id, title: w.title, level: w.level, href: `/routines/${period}#${w.id}` });

const daysNote = (mask) => (mask === EVERY_DAY ? null : maskToDays(mask).length === 1 ? `Only on ${describeDays(mask)}` : describeDays(mask));

// A card is "every day only" when every product on it is used every day: it holds on all seven days and says nothing
// about any particular day, so it is shown once, in Every Day.
function everyDayOnly(warning, items) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const ids = Array.isArray(warning.productIds) ? warning.productIds : [];
  return ids.length > 0 && ids.every((id) => byId.has(id) && byId.get(id).days === EVERY_DAY);
}

// day: 'mon'..'sun' or anything else (no day chosen).
function parseDay(value) {
  return typeof value === 'string' && DAYS.includes(value) ? value : null;
}

// page: the result of buildRoutinePage (panels for am and pm). selectedDay: 'mon'..'sun' or null.
function buildWeek(page, selectedDay) {
  const panels = page && Array.isArray(page.panels) ? page.panels : [];
  const chosen = parseDay(selectedDay);
  const shared = panels.map((panel) => ({ panel, every: (panel.warnings || []).filter((w) => everyDayOnly(w, panel.items || [])) }));

  const everyDay = shared.map(({ panel, every }) => ({
    period: panel.period,
    label: panel.shortLabel,
    products: (panel.items || []).filter((item) => item.days === EVERY_DAY).map(toProduct),
    conflicts: every.map((w) => conflictLink(w, panel.period)),
    conflictText: every.length === 0 ? null : countText(every.length),
  }));

  const days = DAYS.map((day, i) => ({
    day,
    label: DAY_LABELS[day],
    name: FULL_NAMES[day],
    periods: shared.map(({ panel, every }) => {
      const warnings = (panel.warnings || []).filter((w) => !every.includes(w) && Array.isArray(w.days) && w.days.includes(day));
      return {
        period: panel.period,
        label: panel.shortLabel,
        products: (panel.items || []).filter((item) => item.days !== EVERY_DAY && item.days & (1 << i)).map(toProduct),
        conflicts: warnings.length === 0 ? null : { count: warnings.length, text: countText(warnings.length), href: hrefFor(panel.period, warnings) },
      };
    }),
  }));
  days.forEach((d) => { d.extra = d.periods.some((p) => p.products.length > 0); });

  // The chosen day in full: steps renumbered for that day, in the routine's application order.
  let selected = null;
  if (chosen) {
    const i = DAYS.indexOf(chosen);
    selected = {
      day: chosen,
      name: FULL_NAMES[chosen],
      prev: DAYS[(i + 6) % 7],
      next: DAYS[(i + 1) % 7],
      periods: panels.map((panel) => ({
        period: panel.period,
        label: panel.shortLabel,
        // daysNote: for a product with specific days, "Only on Tue" (one day) or "Tue, Fri" (several); null for every day.
        products: (panel.items || []).filter((item) => item.days & (1 << i)).map((item) => ({ ...toProduct(item), daysNote: daysNote(item.days) })),
        conflicts: (panel.warnings || []).filter((w) => Array.isArray(w.days) && w.days.includes(chosen)).map((w) => conflictLink(w, panel.period)),
      })),
    };
    selected.empty = selected.periods.every((p) => p.products.length === 0);
  }

  const hasEveryDay = everyDay.some((p) => p.products.length > 0);
  // false when no routine step has specific days: every day is the same, so there is nothing to pick.
  const hasSpecificDays = days.some((d) => d.extra);
  return {
    everyDay, hasEveryDay, hasSpecificDays, days, selected, planNote: PLAN_NOTE, sameNote: SAME_NOTE,
    picker: DAYS.map((day) => ({ day, label: DAY_LABELS[day], name: FULL_NAMES[day], current: day === chosen })),
    empty: !hasEveryDay && !days.some((d) => d.extra),
  };
}

module.exports = { buildWeek, parseDay, FULL_NAMES, PLAN_NOTE, SAME_NOTE };
