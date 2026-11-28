// Routine page: the "Removed <product>" toast. This script (1) takes ?removed=, ?moved=, ?at=, ?days= and ?kept= out of the address with
// history.replaceState, so a reload does not show the toast again, (2) keeps room at the bottom of the page for the
// toast, so it never covers the last content, and (3) hides the toast after a while. Without JavaScript the toast
// simply stays, with Undo. The pure part is tested in lib/routine-address.test.js.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    api.start(root.document, root.window || root);
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var SPACE_AFTER_TOAST = 16; // px between the toast and the last content

  // The address without the toast parameters; everything else (path, other parameters, #hash) stays.
  function addressWithoutToast(href) {
    var url = new URL(href, 'https://example.invalid');
    url.searchParams.delete('removed');
    url.searchParams.delete('at');
    url.searchParams.delete('days');
    url.searchParams.delete('moved');
    url.searchParams.delete('kept');
    return url.pathname + url.search + url.hash;
  }

  function start(document, window) {
    var toast = document.getElementById('toast');
    if (!toast) return;

    try {
      window.history.replaceState(null, '', addressWithoutToast(window.location.href));
    } catch (e) {
      // an old browser: the address keeps its parameters, which only matters on reload
    }

    // The page gets bottom padding equal to the toast's height plus 16px while the toast is showing (the
    // stylesheet has a fallback value for the moment before this runs, or without JavaScript).
    function makeRoom() {
      document.body.style.setProperty('--toast-space', toast.offsetHeight + SPACE_AFTER_TOAST + 'px');
    }
    makeRoom();
    window.addEventListener('resize', makeRoom); // a narrower window can wrap the text and make the toast taller

    var timer = null;
    function hide() {
      toast.hidden = true; // the stylesheet only adds the padding while the toast is not hidden
    }
    function begin() {
      window.clearTimeout(timer);
      timer = window.setTimeout(hide, 10000);
    }
    function hold() {
      window.clearTimeout(timer);
    }

    // Never take the toast away from someone who is using it (pointer or keyboard is on it)
    toast.addEventListener('mouseenter', hold);
    toast.addEventListener('focusin', hold);
    toast.addEventListener('mouseleave', begin);
    toast.addEventListener('focusout', begin);
    begin();
  }

  return { addressWithoutToast: addressWithoutToast, start: start };
});
