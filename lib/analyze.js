// Logic behind POST /api/analyze, kept free of Express so it can be unit tested.
const defaultActives = require('../data/actives.json');
const { MAX_INPUT_LENGTH, findActives, readList } = require('./ingredients');
const { sourceName } = require('./sources');
const { startNoteOf } = require('./start-note');
const defaultOthers = require('../data/others.json');
const { findOthers, publicOther } = require('./others');
const { findStrengths, strengthText, strengthNoteOf } = require('./strength');

// The fields of an active that the API shows. inciAliases stays internal.
// sourceName is the publisher to show next to the link (null when there is no source).
function publicActive(active, strengths = new Map()) {
  const { id, name, category, summary, sourceUrl } = active;
  const startNote = startNoteOf(active);
  const strength = strengths.get(id);
  const strengthNote = strengthNoteOf(active);
  return {
    id, name, category, summary, sourceUrl, sourceName: sourceName(sourceUrl),
    ...(startNote ? { startNote } : {}),
    ...(strength ? { strength: { ...strength, text: strengthText(strength) } } : {}),
    ...(strengthNote ? { strengthNote } : {}),
  };
}

// Common actives first: priority 1 is the most common, 3 the least (missing counts as 3). The sort is stable, so
// actives with the same priority keep the order they have on the label.
function byPriority(list) {
  const rank = (a) => (Number.isInteger(a.priority) ? a.priority : 3);
  return list.map((a, i) => [a, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map(([a]) => a);
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// body: the parsed JSON request body, expected to look like { "text": "Aqua, Niacinamide" }.
// Returns { status, body } for the route to send as JSON.
function analyzeRequest(body, actives = defaultActives, others = defaultOthers) {
  if (!isPlainObject(body) || typeof body.text !== 'string') {
    return { status: 400, body: { error: 'Send JSON like {"text": "Aqua, Niacinamide, Glycerin"}.' } };
  }

  // spans: where each recognised item sits in body.text (UTF-16 indexes), so the page can mark them.
  const read = readList(body.text, actives);
  const strengths = findStrengths('', body.text.slice(0, MAX_INPUT_LENGTH), actives);
  const response = {
    actives: byPriority(findActives(body.text, actives)).map((a) => publicActive(a, strengths)),
    spans: read.spans.map(({ start, end, id }) => ({ start, end, id })),
    // Common base ingredients with the functions CosIng lists (see lib/others.js). Never marked on the list.
    others: findOthers(body.text, others).map(publicOther),
  };

  // True only when the whole-text scan found an active the split into items did not (a label without commas).
  if (read.scanOnlyIds.length > 0) response.wholeTextScan = true;

  // Only the first MAX_INPUT_LENGTH characters are read. Say so, so a caller
  // never mistakes "nothing found" for "nothing in the cut-off part".
  if (body.text.length > MAX_INPUT_LENGTH) response.truncated = true;

  return { status: 200, body: response };
}

module.exports = { analyzeRequest, byPriority };
