// "Opened on" and "Use within N months" (the open-jar symbol on a pack, PAO). Pure: dates are 'YYYY-MM-DD' strings and
// `today` is passed in, so nothing here reads the clock. We only keep what the person typed; we never say a product is
// safe or unsafe, only whether the date they worked out has passed.
const PAO_CHOICES = [3, 6, 9, 12, 18, 24, 36];
const PAO_MAX = 60; // same limit as the CHECK products_pao_months_max in db/schema.sql
const SOON_DAYS = 30; // "Ends soon" when the end date is today or within this many days
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');
const daysIn = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate(); // month 1-12
const toIso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

// A real calendar date written YYYY-MM-DD, else null ("2026-02-30" and "2026-2-3" are not accepted).
function parseIsoDate(value) {
  const m = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > daysIn(year, month)) return null;
  return value;
}

// today: a Date. The server does not know the person's time zone, so a date up to one day ahead of UTC is allowed.
function parseOpenedOn(value, today) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '') return { value: '' };
  const iso = parseIsoDate(text);
  if (!iso) return { error: 'Enter the date as day, month and year.' };
  const limit = new Date(today.getTime() + 24 * 3600 * 1000);
  if (iso > toIso(limit)) return { error: 'The opening date cannot be in the future.' };
  return { value: iso };
}

// Whole months 1-60, or '' for not set.
function parsePaoMonths(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '') return { value: '' };
  if (!/^\d{1,2}$/.test(text) || Number(text) < 1 || Number(text) > PAO_MAX) return { error: `Choose a number of months from 1 to ${PAO_MAX}.` };
  return { value: String(Number(text)) };
}

// Opened date plus N months; a day that does not exist in the target month moves to its last day (31 Jan + 1 = 28/29 Feb).
function addMonths(iso, months) {
  const [y, m, d] = iso.split('-').map(Number);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${pad(month)}-${pad(Math.min(d, daysIn(year, month)))}`;
}

const format = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };

// What the Products page prints: { text, passed } or null when nothing was entered.
function describePao({ openedOn, paoMonths }, today) {
  const opened = parseIsoDate(openedOn);
  const months = Number.isInteger(paoMonths) && paoMonths >= 1 && paoMonths <= PAO_MAX ? paoMonths : null;
  if (!opened && !months) return null;
  const parts = [];
  if (opened) parts.push(`Opened ${format(opened)}`);
  if (months) parts.push(`use within ${months} ${months === 1 ? 'month' : 'months'}${opened ? '' : ' of opening'}`);
  if (!opened || !months) return { text: parts.join(' · '), passed: false };
  const ends = addMonths(opened, months);
  const todayIso = toIso(today);
  const passed = ends < todayIso;
  const daysLeft = Math.round((Date.parse(ends) - Date.parse(todayIso)) / 86400000);
  const soon = !passed && daysLeft <= SOON_DAYS;
  parts.push(passed ? `end date was ${format(ends)}` : `ends ${format(ends)}`);
  // alert / soon / short are the words for the warning line (always shown with an icon, never colour alone); no safety claims.
  return {
    text: parts.join(' · '),
    passed,
    alert: passed ? 'The date on the pack has passed. Check the pack.' : null,
    soon: soon ? `Ends soon · ${format(ends)}` : null,
    short: passed ? 'The date has passed' : soon ? `Ends soon · ${format(ends)}` : null,
  };
}

module.exports = { PAO_CHOICES, PAO_MAX, SOON_DAYS, parseIsoDate, parseOpenedOn, parsePaoMonths, addMonths, describePao };
