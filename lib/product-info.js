// What the Products and Routines pages say about ONE product, worked out from its raw ingredient list. Pure: no
// database, no Express. The wording lives here so it can be tested; the views only print it.
const defaultActives = require('../data/actives.json');
const { findActives } = require('./ingredients');
const { suggestTiming } = require('./timing');
const { sourceName } = require('./sources');
const { categoryLabel } = require('../public/analyse-helpers');

// Our own plain-language description of a family, used in brackets in a suggestion. Only families where we
// can say it without claiming more than the sources do; any other family is simply named by the active.
const KINDS = {
  aha: 'an AHA (a type of exfoliant)',
  bha: 'a BHA (a type of exfoliant)',
  pha: 'a PHA (a type of exfoliant)',
  retinoid: 'a retinoid (a vitamin A-related ingredient)',
};

const NO_ACTIVES_NOTE = "We don't know enough about this product to suggest a time.";

// "Glycolic acid" -> "glycolic acid", but "AHA"-style names and names like "L-Ascorbic Acid" keep their capitals.
const lowerFirst = (name) => (/^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);

// "Has glycolic acid, an AHA (a type of exfoliant). DermNet says ..." : our description first, then the source's words.
function suggestionText(active, reason) {
  const kind = KINDS[active.category];
  const has = kind ? `Has ${lowerFirst(active.name)}, ${kind}.` : `Has ${lowerFirst(active.name)}.`;
  return `${has} ${reason}`;
}

// Returns:
//   actives:  [{ id, name, category, categoryName, summary, sourceUrl, sourceName }]  ("What's Inside?": the same sentences as the home page)
//   ingredients: the full list as typed (for the end of "What's Inside?")
//   mainCategory: category of the first known active on the label, or null
//   timing:   { key ('morning'|'evening'|'either'), label, note, suggestions: [{ text, sourceUrl, sourceName }] }
//             label is 'Suggested: Evening' / 'Suggested: Morning' / 'No Set Time'; note is set only for 'No Set Time'
function describeProduct(ingredientsRaw, actives = defaultActives) {
  const found = findActives(typeof ingredientsRaw === 'string' ? ingredientsRaw : '', actives);
  const timing = suggestTiming(found);
  const byId = new Map(found.map((a) => [a.id, a]));
  return {
    actives: found.map((a) => ({
      id: a.id, name: a.name, category: a.category, categoryName: categoryLabel(a.category), summary: a.summary,
      sourceUrl: typeof a.sourceUrl === 'string' ? a.sourceUrl : '',
      sourceName: a.sourceUrl ? sourceName(a.sourceUrl) : '',
    })),
    mainCategory: found.length > 0 ? found[0].category : null,
    ingredients: typeof ingredientsRaw === 'string' ? ingredientsRaw.trim() : '',
    timing: {
      key: timing.timing,
      label: timing.label,
      note: timing.timing === 'either' ? (found.length === 0 ? NO_ACTIVES_NOTE : timing.note) : null,
      suggestions: timing.reasons.map((r) => ({ text: suggestionText(byId.get(r.id), r.reason), sourceUrl: r.sourceUrl, sourceName: r.sourceName })),
    },
  };
}

module.exports = { KINDS, NO_ACTIVES_NOTE, suggestionText, describeProduct };
