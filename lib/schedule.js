// Which days of the week a product is used in a routine. Pure: no database, no Express.
// Stored as a number (bit 0 = Monday ... bit 6 = Sunday); 127 means every day.
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_LABELS = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const EVERY_DAY = 127;

function isValidMask(value) {
  return Number.isInteger(value) && value >= 1 && value <= EVERY_DAY;
}

function daysToMask(days) {
  return days.reduce((mask, day) => mask | (1 << DAYS.indexOf(day)), 0);
}

function maskToDays(mask) {
  return isValidMask(mask) ? DAYS.filter((day, i) => mask & (1 << i)) : [];
}

// The form sends `days` as one checkbox value or several. Anything else, an unknown day, or no day at all is an
// error: the person removes a product from the routine instead of using it on no day.
function parseDays(body) {
  const raw = body && typeof body === 'object' ? body.days : undefined;
  const list = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  if (list.length === 0) return { error: 'Choose at least one day.' };
  if (list.some((day) => typeof day !== 'string' || !DAYS.includes(day))) return { error: 'Choose days from Mon to Sun.' };
  return { mask: daysToMask(list) };
}

// "Every day", "Mon", "Mon, Wed, Fri". A value that is not a valid mask reads as every day (the column default).
function describeDays(mask) {
  if (!isValidMask(mask) || mask === EVERY_DAY) return 'Every day';
  return maskToDays(mask).map((day) => DAY_LABELS[day]).join(', ');
}

module.exports = { DAYS, DAY_LABELS, EVERY_DAY, isValidMask, daysToMask, maskToDays, parseDays, describeDays };
