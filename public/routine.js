// Routine page: the "Removed <product>" toast goes away by itself after a while, and its ?removed= is taken
// out of the address so a reload does not show it again. Without JavaScript the toast simply stays, with Undo.
(function () {
  var toast = document.getElementById('toast');
  if (!toast) return;

  try {
    var url = new URL(window.location.href);
    if (url.searchParams.has('removed')) {
      url.searchParams.delete('removed');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  } catch (e) {
    // an old browser: the address keeps its ?removed=, which only matters on reload
  }

  var timer = null;
  function start() {
    window.clearTimeout(timer);
    timer = window.setTimeout(function () {
      toast.hidden = true;
    }, 10000);
  }
  function hold() {
    window.clearTimeout(timer);
  }

  // Never take the toast away from someone who is using it (pointer or keyboard is on it)
  toast.addEventListener('mouseenter', hold);
  toast.addEventListener('focusin', hold);
  toast.addEventListener('mouseleave', start);
  toast.addEventListener('focusout', start);
  start();
})();
