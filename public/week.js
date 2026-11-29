// Week page: marks today. The server does not know the person's time zone, so the browser's own date decides.
// Without JavaScript nothing is marked. The pure part is tested in lib/week.test.js.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    api.start(root.document);
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

  // Date.getDay() is 0 for Sunday; the week here starts on Monday.
  function dayKey(date) {
    return DAYS[(date.getDay() + 6) % 7];
  }

  function start(doc) {
    var today = doc.querySelector('[data-day="' + dayKey(new Date()) + '"]');
    if (today) today.setAttribute('aria-current', 'date');
  }

  return { dayKey: dayKey, start: start };
});
