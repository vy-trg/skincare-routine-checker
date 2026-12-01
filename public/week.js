// Week page: marks today, and opens today's day view when no ?day= was given. The server does not know the person's
// time zone, so the browser's own date decides. Without JavaScript nothing is marked and the person picks a day
// (the picker is made of real links). The pure part is tested in lib/week.test.js.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    api.start(root.document, root.location);
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

  // Date.getDay() is 0 for Sunday; the week here starts on Monday.
  function dayKey(date) {
    return DAYS[(date.getDay() + 6) % 7];
  }

  function start(doc, loc) {
    var key = dayKey(new Date());
    var today = doc.querySelector('[data-day="' + key + '"]');
    if (today) today.setAttribute('aria-current', 'date');
    var pick = doc.querySelector('[data-pick="' + key + '"]');
    if (pick) pick.setAttribute('data-today', 'true');
    // No day chosen (and there is something to show): go to today. replace, so Back does not bounce.
    if (!doc.getElementById('week-selected') && doc.getElementById('week-choose') && loc) loc.replace('/routines/week?day=' + key);
  }

  return { dayKey: dayKey, start: start };
});
