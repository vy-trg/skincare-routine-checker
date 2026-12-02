// Strength from the label: a percentage that the product's own name or ingredient list states next to an active
// ("Niacinamide 10% + Zinc 1%", "Retinol 0.3%"). We only read what is printed; we never work out or suggest a strength.
// Pure: no database, no Express.
const { parseIngredients, matchKey, candidatesFor, aliasMap } = require('./ingredients');

const LABEL_LINE = 'Follow the label for how much and how often to use it.';
const NUMBER = '(\\d{1,3}(?:[.,]\\d{1,2})?)';
const ESCAPE = /[.*+?^${}()|[\]\\]/g;

// "10%", "0.3 %", "1,5%" -> "10%", "0.3%", "1,5%" (as printed, without a space). Null unless 0 < n <= 100.
function cleanPercent(digits) {
  const n = Number(digits.replace(',', '.'));
  return n > 0 && n <= 100 ? `${digits}%` : null;
}

// Percentages in the list, per active: an item such as "Retinol 0.3%" or "Retinol (0.3%)". The list is read with the
// same rules as the matching (parseIngredients keeps the comma in "1,5%"). First percentage of an active wins.
function fromLabel(text, byKey) {
  const found = new Map();
  for (const item of parseIngredients(text)) {
    const match = new RegExp(`${NUMBER}\\s*%`).exec(item);
    if (!match) continue;
    const value = cleanPercent(match[1]);
    if (!value) continue;
    const bare = item.replace(new RegExp(`\\(?\\s*${NUMBER}\\s*%\\s*\\)?`, 'g'), ' ');
    for (const candidate of candidatesFor(bare)) {
      const active = byKey.get(matchKey(candidate));
      if (active && !found.has(active.id)) found.set(active.id, value);
    }
  }
  return found;
}

// Percentages in the product name: "<name> 10%" or "10% <name>" for any alias of an active. Aliases are matched as
// whole words, hyphens and spaces alike, so "Zinc 1%" is only read if "Zinc" is itself one of our aliases.
function fromName(name, actives) {
  const found = new Map();
  if (typeof name !== 'string' || !/%/.test(name)) return found;
  const text = matchKey(name.replace(/\s*%/g, '%'));
  // Longest alias first, and a stretch of text is used once: "Alpha-Arbutin 2%" is alpha-arbutin, not also arbutin.
  const aliases = [];
  for (const active of actives) {
    for (const alias of (active && active.inciAliases) || []) {
      const key = matchKey(alias);
      if (key !== '') aliases.push({ id: active.id, key });
    }
  }
  aliases.sort((x, y) => y.key.length - x.key.length);
  const used = [];
  for (const { id, key } of aliases) {
    const words = key.split(' ').map((w) => w.replace(ESCAPE, '\\$&')).join('[ ]');
    const word = new RegExp(`(?<![a-z0-9])${words}(?![a-z0-9])`, 'g');
    for (const m of text.matchAll(word)) {
      const start = m.index;
      const end = start + m[0].length;
      if (used.some(([s0, e0]) => start < e0 && end > s0)) continue;
      const after = new RegExp(`^[ :]*${NUMBER}%`).exec(text.slice(end));
      const before = new RegExp(`${NUMBER}%[ ]*(?:of[ ])?$`).exec(text.slice(0, start));
      const digits = (after && after[1]) || (before && before[1]);
      used.push([start, end]);
      const value = digits && cleanPercent(digits);
      if (value && !found.has(id)) found.set(id, value);
    }
  }
  return found;
}

// Returns Map(activeId -> { value: '10%', from: 'label' | 'name' }). The ingredient list wins over the name when both
// state a percentage for the same active, because it is the more specific place.
function findStrengths(name, ingredientsRaw, actives) {
  const list = Array.isArray(actives) ? actives : [];
  const result = new Map();
  for (const [id, value] of fromName(name, list)) result.set(id, { value, from: 'name' });
  for (const [id, value] of fromLabel(typeof ingredientsRaw === 'string' ? ingredientsRaw : '', aliasMap(list))) {
    result.set(id, { value, from: 'label' });
  }
  return result;
}

// The words next to the chip: "10% · from the name".
function strengthText(strength) {
  if (!strength) return '';
  return `${strength.value} · from the ${strength.from === 'name' ? 'name' : 'label'}`;
}

// A concentration note, only where an opened DermNet or AAD page states it ("strengthNote" + "strengthNoteSourceUrl" in
// data/actives.json), worded as what the source says. No source, no note. Always followed by the fixed label line.
function strengthNoteOf(active) {
  if (!active || typeof active.strengthNote !== 'string' || !/^https:\/\//.test(active.strengthNoteSourceUrl || '')) return null;
  const { sourceName } = require('./sources');
  return { text: active.strengthNote, sourceUrl: active.strengthNoteSourceUrl, sourceName: sourceName(active.strengthNoteSourceUrl), labelLine: LABEL_LINE };
}

module.exports = { findStrengths, strengthText, strengthNoteOf, LABEL_LINE };
