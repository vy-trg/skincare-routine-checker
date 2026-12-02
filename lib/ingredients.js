// Pure helpers for reading ingredient lists. No database, no Express.
const defaultLookalikes = require('../data/lookalikes.json');

// Longest input we look at. Anything beyond this is ignored.
const MAX_INPUT_LENGTH = 5000;

// "Ingredients:" / "Full ingredients -" at the very start of the text.
const LEADING_HEADING = /^\s*(?:full\s+)?ingredients?\b\s*[:\-：]?\s*/i;

// "Active ingredients:" / "Inactive ingredient:" anywhere in the text.
// The colon is required so ordinary words are never touched.
const INNER_HEADING = /\b(?:in)?active\s+ingredients?\s*[:：]/gi;

// Hyphen look-alikes copied from web pages (U+2010 to U+2015 and the minus sign).
const ODD_DASHES = /[‐-―−]/g;

const WHITESPACE = /\s+/g;
const TRAILING_DOTS = /[.\s]+$/;
// A printed strength next to a name ("10%", "(0.3%)", "1,5%") is not part of the name, so it is ignored when matching.
const PERCENT = /\(?\s*\d+(?:[.,]\d+)?\s*%\s*\)?/g;
const dropPercent = (name) => name.replace(PERCENT, ' ').replace(WHITESPACE, ' ').trim();
const DIGIT = /[0-9]/;

// The longest single ingredient name we expect between two separators, in words.
const MAX_NAME_WORDS = 6;

const OPENING_BRACKETS = '([{';
const CLOSING_BRACKETS = ')]}';

// Is the character at `index` a list separator?
// Commas, semicolons, line breaks and the bullets some labels use ("•", "·") separate items, except a comma that sits
// between two digits (1,2-Hexanediol), which is part of the name.
function isSeparatorAt(text, index) {
  const char = text[index];
  if (char === ';' || char === '\n' || char === '\r' || char === '•' || char === '·') return true;
  if (char !== ',') return false;
  return !(DIGIT.test(text[index - 1] || '') && DIGIT.test(text[index + 1] || ''));
}

// For every character, 1 if it sits inside a matched pair of brackets, else 0.
// A regex cannot count nesting, so this is a small stack-based scan.
// An opening bracket without a closing one (or the reverse) is ignored, so a
// stray "(" can never swallow the rest of the list.
function insideBrackets(text) {
  const change = new Int32Array(text.length + 1);
  const open = [];
  for (let i = 0; i < text.length; i += 1) {
    if (OPENING_BRACKETS.includes(text[i])) {
      open.push(i);
    } else if (CLOSING_BRACKETS.includes(text[i]) && open.length > 0) {
      const start = open.pop();
      change[start] += 1;
      change[i + 1] -= 1;
    }
  }
  const inside = new Uint8Array(text.length);
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    depth += change[i];
    inside[i] = depth > 0 ? 1 : 0;
  }
  return inside;
}

// Where each item starts and ends in the text ([start, end), separators excluded).
function splitRanges(text) {
  const inside = insideBrackets(text);
  const ranges = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (!inside[i] && isSeparatorAt(text, i)) {
      ranges.push({ start, end: i });
      start = i + 1;
    }
  }
  ranges.push({ start, end: text.length });
  return ranges;
}

function splitItems(text) {
  return splitRanges(text).map((range) => text.slice(range.start, range.end));
}

// Did the length cap fall between two items (so the last kept item is complete)?
function capIsClean(input) {
  const window = input.slice(0, MAX_INPUT_LENGTH * 4);
  const inside = insideBrackets(window);
  return [MAX_INPUT_LENGTH, MAX_INPUT_LENGTH - 1].some(
    (index) => isSeparatorAt(window, index) && !inside[index],
  );
}

// The end of a label often carries a batch code after the last ingredient: "ETHYLHEXYLGLYCERIN. (Code F.I.L. D235671/1)"
// or "TOCOPHEROL. N70027100/1". Only the LAST item is cleaned: a bracketed "(Code F.I.L. ...)" / "(F.I.L. ...)", or a
// lone code (one letter, at least 5 digits, optional "/digits") after a period or a space. Names, "1.5%" and
// "1,2-hexanediol" are never touched, because neither pattern matches them.
const TRAILING_CODE = /(?:\.?\s*\((?:code\s+)?f\.i\.l\.[^()]*\)|(?:\.|\s)\s*[a-z]\d{5,}(?:\/\d+)?)\s*$/i;
function stripTrailingCode(item) {
  return item.replace(TRAILING_CODE, '').trim().replace(TRAILING_DOTS, '').trim();
}

// Splits a pasted ingredient list into lowercase, tidy item names.
// Duplicates and order are kept; findActives does the deduplication.
function parseIngredients(input) {
  if (typeof input !== 'string') return [];

  const truncated = input.length > MAX_INPUT_LENGTH;
  const cleanCut = truncated ? capIsClean(input) : true;

  const text = (truncated ? input.slice(0, MAX_INPUT_LENGTH) : input)
    .replace(ODD_DASHES, '-')
    .replace(INNER_HEADING, '\n') // a heading acts like a line break, so it never sticks to an item
    .replace(LEADING_HEADING, '');

  const items = splitItems(text)
    .map((item) => item.replace(WHITESPACE, ' ').trim().replace(TRAILING_DOTS, '').trim().toLowerCase())
    .filter((item) => item !== '');

  if (items.length > 0) items[items.length - 1] = stripTrailingCode(items[items.length - 1]);
  if (items[items.length - 1] === '') items.pop();

  // An item cut in half by the cap could be mistaken for a different name.
  if (!cleanCut) items.pop();

  return items;
}

// The form of a name used for comparing: lowercase, with hyphens and runs of
// spaces treated as one space. "Alpha-Arbutin" and "alpha arbutin" share a key.
// Words are never joined or fuzzy-matched: "alphaarbutin" has a different key.
function matchKey(value) {
  if (typeof value !== 'string') return '';
  return value.replace(ODD_DASHES, '-').replace(/-/g, ' ').replace(WHITESPACE, ' ').trim().toLowerCase();
}

const BRACKET_GROUP = /[(\[{]([^()\[\]{}]*)[)\]}]/;
const BRACKET_PART_SEPARATOR = /[,;/]/;

// The names to try for one parsed item: the item with its brackets removed,
// then each part found inside a bracket. "vitamin c (ascorbic acid)" gives
// ["vitamin c", "ascorbic acid"].
function candidatesFor(item) {
  let rest = item;
  const inner = [];
  let group = BRACKET_GROUP.exec(rest);
  while (group !== null) {
    inner.push(...group[1].split(BRACKET_PART_SEPARATOR));
    rest = `${rest.slice(0, group.index)} ${rest.slice(group.index + group[0].length)}`;
    group = BRACKET_GROUP.exec(rest);
  }
  return [rest, ...inner];
}

function aliasMap(actives) {
  const byKey = new Map();
  for (const active of actives) {
    for (const alias of (active && active.inciAliases) || []) {
      const key = matchKey(alias);
      if (key !== '' && !byKey.has(key)) byKey.set(key, active);
    }
  }
  return byKey;
}

// Returns the actives found in the pasted list: each once, in the order they first appear on the label.
// Two readings are merged (see readList): the list split into items, where an item must equal an alias
// (ignoring case, hyphens and extra spaces), and a scan of the whole text for alias words.
function findActives(text, actives) {
  if (!Array.isArray(actives)) return [];

  const byId = new Map(actives.filter((a) => a && typeof a.id === 'string').map((a) => [a.id, a]));
  const found = new Set();
  for (const span of readList(text, actives).spans) {
    for (const id of span.ids) found.add(byId.get(id));
  }
  return [...found];
}

// Where in the pasted text each recognised item is, so the page can mark it. Same reading rules as
// parseIngredients and findActives (same cap, headings, separators, brackets and matching), but the
// positions refer to the text as it was typed: headings are blanked out, never removed, so nothing shifts.
// Returns [{ start, end, id, ids }] in text order: [start, end) in UTF-16 units (JavaScript string
// indexes), id = the first active the item matches, ids = every active it matches (almost always one).
// An item is marked whole ("Vitamin C (Ascorbic Acid)" is one span), and every occurrence is marked.
function splitSpans(text, actives) {
  if (typeof text !== 'string' || !Array.isArray(actives)) return { spans: [], masked: '', cleanCut: true };

  const truncated = text.length > MAX_INPUT_LENGTH;
  const cleanCut = truncated ? capIsClean(text) : true;
  const blank = (char) => (match) => char.repeat(match.length);
  const masked = (truncated ? text.slice(0, MAX_INPUT_LENGTH) : text)
    .replace(ODD_DASHES, '-')
    .replace(INNER_HEADING, blank('\n'))
    .replace(LEADING_HEADING, blank(' '));

  const items = [];
  for (const range of splitRanges(masked)) {
    const raw = masked.slice(range.start, range.end);
    const name = raw.replace(WHITESPACE, ' ').trim().replace(TRAILING_DOTS, '').trim().toLowerCase();
    if (name === '') continue;
    const start = range.start + (raw.length - raw.trimStart().length);
    const end = range.start + raw.replace(TRAILING_DOTS, '').length;
    items.push({ start, end, name });
  }
  const allItems = items.slice(); // the scan reads every item; it drops a match that touches the cut itself
  if (!cleanCut) items.pop();

  const byKey = aliasMap(actives);
  const spans = [];
  for (const item of items) {
    const ids = [];
    for (const candidate of candidatesFor(dropPercent(item.name))) {
      const active = byKey.get(matchKey(candidate));
      if (active && !ids.includes(active.id)) ids.push(active.id);
    }
    if (ids.length > 0) spans.push({ start: item.start, end: item.end, id: ids[0], ids });
  }
  return { spans, masked, cleanCut, items: allItems };
}

// A name as a pattern: its words, with spaces or hyphens between them, case ignored.
function namePattern(name) {
  const words = matchKey(name).split(' ').filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return words.length === 0 ? null : words.join('[\\s-]+');
}

// The whole-text scan, for labels where commas are missing (periods or only spaces between ingredients).
// Every known alias is looked for as whole words, case ignored. The longest match wins and matches never overlap,
// so "Hyaluronate Sodium" is taken before anything shorter. The names in data/lookalikes.json (other
// ingredients that CONTAIN an active's name, like Capryloyl Salicylic Acid) are matched too, and swallow
// their words without being reported. Only whole words match: tocopheryl is not tocopherol.
// Only the places in `regions` are scanned (see readList). Returns [{ start, end, id }] in text order,
// positions in `masked` (the same length as the typed text).
function scanWholeText(masked, cleanCut, actives, lookalikes, regions) {
  const candidates = [];
  const add = (name, id) => {
    const pattern = namePattern(name);
    if (pattern === null) return;
    const regex = new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, 'giu');
    let match = regex.exec(masked);
    while (match !== null) {
      const start = match.index;
      const end = start + match[0].length;
      if (regions.some((r) => start >= r.start && end <= r.end)) candidates.push({ start, end, id });
      match = regex.exec(masked);
    }
  };
  for (const active of actives) {
    for (const alias of (active && active.inciAliases) || []) add(alias, active.id);
  }
  for (const name of lookalikes) add(name, null);

  candidates.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  const taken = [];
  for (const c of candidates) {
    if (!cleanCut && c.end === masked.replace(TRAILING_DOTS, '').length) continue; // may be a name cut in half by the cap
    if (taken.some((t) => c.start < t.end && t.start < c.end)) continue;
    taken.push(c);
  }
  return taken.filter((t) => t.id !== null).sort((a, b) => a.start - b.start);
}

// Both readings of the list, merged. The split reading (every item between separators must equal an alias) is
// exact. The scan reading finds actives in text that was not split into items. A scan match that overlaps an
// item the split reading already marked is dropped, so nothing is marked twice.
// Returns:
//   spans:       [{ start, end, id, ids }] in text order, positions in the text as typed
//   scanOnlyIds: ids of actives that ONLY the scan found (the page tells the person it searched the whole text)
function readList(text, actives, lookalikes = defaultLookalikes) {
  if (typeof text !== 'string' || !Array.isArray(actives)) return { spans: [], scanOnlyIds: [] };
  const { spans, masked, cleanCut, items } = splitSpans(text, actives);
  const splitIds = new Set(spans.flatMap((s) => s.ids));

  // Where the scan may look: the items the split reading did not understand AND that look like run-on text.
  // An item counts as run-on when it holds a sentence break (". ") or is longer than any single ingredient name
  // (over 6 words): a label with no commas is one long item. Every other item is read exactly as before, so
  // "Retinol Palmitate" or "Salicylic Acid Sodium Salt" never match, in a comma list or on their own.
  const runOn = (item) => /\.\s+\S/.test(masked.slice(item.start, item.end)) || item.name.split(' ').length > MAX_NAME_WORDS;
  const regions = items
    .filter((item) => !spans.some((s) => s.start >= item.start && s.end <= item.end))
    .filter(runOn)
    .map(({ start, end }) => ({ start, end }));

  const extra = scanWholeText(masked, cleanCut, actives, Array.isArray(lookalikes) ? lookalikes : [], regions)
    .filter((m) => !spans.some((s) => m.start < s.end && s.start < m.end))
    .map((m) => ({ start: m.start, end: m.end, id: m.id, ids: [m.id] }));

  const scanOnlyIds = [...new Set(extra.map((m) => m.id).filter((id) => !splitIds.has(id)))];
  return { spans: [...spans, ...extra].sort((a, b) => a.start - b.start), scanOnlyIds };
}

function findActiveSpans(text, actives) {
  return readList(text, actives).spans;
}

module.exports = { MAX_INPUT_LENGTH, parseIngredients, matchKey, findActives, findActiveSpans, readList, candidatesFor, aliasMap, dropPercent };
