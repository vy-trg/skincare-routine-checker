// Products page: filters the list by name as you type. Without JavaScript the search box stays hidden and the whole
// list is shown. The pure part (matches) is tested in lib/products-search.test.js.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    api.start(root.document);
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Case-insensitive "contains" on the name; an empty or blank query matches everything.
  function matches(name, query) {
    var q = String(query == null ? '' : query).trim().toLowerCase();
    return q === '' || String(name == null ? '' : name).toLowerCase().indexOf(q) !== -1;
  }

  function statusText(shown, total, query) {
    if (String(query || '').trim() === '') return '';
    if (shown === 0) return 'No products match "' + String(query).trim() + '".';
    return 'Showing ' + shown + ' of ' + total + (total === 1 ? ' product.' : ' products.');
  }

  function start(doc) {
    // add and edit forms: guess the type from the name as it is typed
    if (doc.defaultView && doc.defaultView.ProductTypes) {
      var pt = doc.defaultView.ProductTypes;
      pt.bindGuess(doc.getElementById('name'), doc.getElementById('type'));
      pt.bindGuess(doc.getElementById('edit-name'), doc.getElementById('edit-type'));
    }
    // Sort: apply on change; the Apply button is only for people without JavaScript.
    var sortSelect = doc.getElementById('product-sort');
    var sortForm = doc.getElementById('product-sort-form');
    var sortApply = doc.getElementById('product-sort-apply');
    if (sortSelect && sortForm) {
      if (sortApply) sortApply.hidden = true;
      sortSelect.addEventListener('change', function () { sortForm.submit(); });
    }
    var field = doc.getElementById('product-search-field');
    var input = doc.getElementById('product-search');
    var list = doc.getElementById('product-list');
    var status = doc.getElementById('product-search-status');
    if (!field || !input || !list) return;
    field.hidden = false;
    var items = Array.prototype.slice.call(list.querySelectorAll('.product'));
    input.addEventListener('input', function () {
      var shown = 0;
      items.forEach(function (item) {
        var ok = matches(item.getAttribute('data-name'), input.value);
        item.hidden = !ok;
        if (ok) shown += 1;
      });
      status.textContent = statusText(shown, items.length, input.value);
    });
  }

  return { matches: matches, statusText: statusText, start: start };
});
