// What the Products and Routines pages say about ONE product, worked out from its raw ingredient list. Pure: no
// database, no Express. The wording lives here so it can be tested; the views only print it.
const defaultActives = require('../data/actives.json');
const { findActives } = require('./ingredients');
const { findStrengths, strengthText, strengthNoteOf, LABEL_LINE } = require('./strength');
const { suggestTiming } = require('./timing');
const { sourceName, labelSources } = require('./sources');
const { startNoteOf } = require('./start-note');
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

// The same descriptions for two or more actives of one family: "Has lactic acid and glycolic acid, AHAs (...)."
const KINDS_PLURAL = {
  aha: 'AHAs (a type of exfoliant)',
  bha: 'BHAs (a type of exfoliant)',
  pha: 'PHAs (a type of exfoliant)',
  retinoid: 'retinoids (vitamin A-related ingredients)',
};

// "Glycolic acid" -> "glycolic acid", but "AHA"-style names and names like "L-Ascorbic Acid" keep their capitals.
const lowerFirst = (name) => (/^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);

// "Has glycolic acid, an AHA (a type of exfoliant). DermNet says ..." : our description first, then the source's words.
function suggestionText(active, reason) {
  const kind = KINDS[active.category];
  const has = kind ? `Has ${lowerFirst(active.name)}, ${kind}.` : `Has ${lowerFirst(active.name)}.`;
  return `${has} ${reason}`;
}

// Reasons that share the same words and source become ONE line: "Has lactic acid and glycolic acid, AHAs (a type of
// exfoliant). DermNet says ...". The family description is used only when every active in the group has the same
// family; otherwise the line just names them.
function suggestionLines(reasons, byId) {
  const groups = [];
  for (const r of reasons) {
    const group = groups.find((g) => g.reason === r.reason && g.sourceUrl === r.sourceUrl);
    if (group) group.items.push(r); else groups.push({ reason: r.reason, sourceUrl: r.sourceUrl, sourceName: r.sourceName, items: [r] });
  }
  const labels = labelSources(groups.map((g) => g.sourceUrl));
  return groups.map((g, i) => {
    let text;
    if (g.items.length === 1) {
      text = suggestionText(byId.get(g.items[0].id), g.reason);
    } else {
      const names = g.items.map((r) => lowerFirst(byId.get(r.id).name));
      const list = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
      const categories = new Set(g.items.map((r) => byId.get(r.id).category));
      const kind = categories.size === 1 ? KINDS_PLURAL[[...categories][0]] : undefined;
      text = `Has ${list}${kind ? `, ${kind}` : ''}. ${g.reason}`;
    }
    return { text, sourceUrl: g.sourceUrl, sourceName: g.sourceName, sourceLabel: labels[i] || g.sourceName };
  });
}

// Returns:
//   actives:  [{ id, name, category, categoryName, summary, sourceUrl, sourceName }]  ("What's Inside?": the same sentences as the home page)
//   ingredients: the full list as typed (for the end of "What's Inside?")
//   mainCategory: category of the first known active on the label, or null
//   timing:   { key ('morning'|'evening'|'either'), label, note, suggestions: [{ text, sourceUrl, sourceName }] }
//             label is 'Suggested: Evening' / 'Suggested: Morning' / 'No Set Time'; note is set only for 'No Set Time'
function describeProduct(ingredientsRaw, actives = defaultActives, productName = '') {
  const found = findActives(typeof ingredientsRaw === 'string' ? ingredientsRaw : '', actives);
  const strengths = findStrengths(productName, ingredientsRaw, actives);
  const timing = suggestTiming(found);
  const byId = new Map(found.map((a) => [a.id, a]));
  return {
    actives: found.map((a) => ({
      id: a.id, name: a.name, category: a.category, categoryName: categoryLabel(a.category), summary: a.summary,
      sourceUrl: typeof a.sourceUrl === 'string' ? a.sourceUrl : '',
      sourceName: a.sourceUrl ? sourceName(a.sourceUrl) : '',
      startNote: startNoteOf(a),
      strength: strengths.has(a.id) ? { ...strengths.get(a.id), text: strengthText(strengths.get(a.id)) } : null,
      strengthNote: strengthNoteOf(a),
      strengthLabelLine: LABEL_LINE,
    })),
    mainCategory: found.length > 0 ? found[0].category : null,
    ingredients: typeof ingredientsRaw === 'string' ? ingredientsRaw.trim() : '',
    timing: {
      key: timing.timing,
      label: timing.label,
      note: timing.timing === 'either' ? (found.length === 0 ? NO_ACTIVES_NOTE : timing.note) : null,
      suggestions: suggestionLines(timing.reasons, byId),
    },
  };
}

module.exports = { KINDS_PLURAL, suggestionLines, KINDS, NO_ACTIVES_NOTE, suggestionText, describeProduct };
