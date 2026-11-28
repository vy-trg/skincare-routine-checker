// Time-of-day guidance for a product, worked out from the known actives it contains. Pure: no database, no Express.
//
// Each active in data/actives.json has an optional `timing`: "morning", "evening" or "either" (the default).
// "morning" and "evening" are set ONLY where a DermNet, AAD or PMC page that was actually opened says so, and then
// the active also has `timingSourceUrl` and `timingReason`. "either" means none of our sources give a time of day:
// it is NOT a claim that the active can be used at any time, so the screen never calls it "Either".
const { findActives } = require('./ingredients');
const { sourceName } = require('./sources');

const TIMINGS = ['morning', 'evening', 'either'];
// A time is a suggestion from a source, never a rule: the screen says "Suggested: Evening", not "Evening only".
const LABELS = { morning: 'Suggested: Morning', evening: 'Suggested: Evening', either: 'No Set Time' };
const NO_TIME_NOTE = 'None of our sources give a time of day for these actives.';

// The timing of one active; a missing or unknown value counts as "either".
function timingOf(active) {
  return active && TIMINGS.includes(active.timing) ? active.timing : 'either';
}

// actives: full records from data/actives.json (as returned by findActives), the ones found in ONE product.
// Returns:
//   timing:        'evening' if ANY active is evening-only, else 'morning' if any is morning-only, else 'either'
//   label:         what to show: 'Suggested: Evening', 'Suggested: Morning' or 'No Set Time'
//   reasons:       for the winning timing, one entry per deciding active: { id, name, timing, reason, sourceUrl, sourceName }
//   alsoMorning:   names of morning-only actives that lost to an evening one (so the screen can say so, not hide it)
//   note:          for 'either' only: the sentence to show under "No Set Time"
// Never changes its input. Anything that is not a list gives 'either'.
function suggestTiming(actives) {
  const list = Array.isArray(actives) ? actives.filter((a) => a && typeof a === 'object') : [];
  const with_ = (timing) => list.filter((a) => timingOf(a) === timing);
  const evening = with_('evening');
  const morning = with_('morning');

  const timing = evening.length > 0 ? 'evening' : morning.length > 0 ? 'morning' : 'either';
  const deciding = timing === 'evening' ? evening : timing === 'morning' ? morning : [];

  const result = {
    timing,
    label: LABELS[timing],
    reasons: deciding.map((a) => ({
      id: a.id,
      name: a.name,
      timing,
      reason: typeof a.timingReason === 'string' ? a.timingReason : '',
      sourceUrl: typeof a.timingSourceUrl === 'string' ? a.timingSourceUrl : '',
      sourceName: sourceName(a.timingSourceUrl),
    })),
    alsoMorning: timing === 'evening' ? morning.map((a) => a.name) : [],
  };
  if (timing === 'either') result.note = NO_TIME_NOTE;
  return result;
}

// The same, from the raw ingredient list of a product.
function suggestTimingForIngredients(ingredientsRaw, actives) {
  return suggestTiming(findActives(ingredientsRaw, actives));
}

module.exports = { TIMINGS, LABELS, NO_TIME_NOTE, timingOf, suggestTiming, suggestTimingForIngredients };
