// Product types: the list, labels, the name guess and the display order. Pure; works in the browser (the guess
// runs while a name is typed) and in Node (lib/product-types.js re-exports it). Tests: lib/product-types.test.js.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.ProductTypes = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // The CHECK constraint on products.product_type in db/schema.sql lists the same values (a test compares them).
  // Listed in a common application order, which is also the order of the steps on the Routines page.
  var PRODUCT_TYPES = ['cleanser', 'toner', 'essence', 'serum', 'treatment', 'eye-cream', 'moisturiser', 'oil', 'sunscreen', 'mask', 'patch', 'other'];
  var LABELS = {
    cleanser: 'Cleanser', toner: 'Toner', essence: 'Essence', serum: 'Serum', treatment: 'Treatment',
    'eye-cream': 'Eye Cream', moisturiser: 'Moisturiser', oil: 'Oil', sunscreen: 'Sunscreen', mask: 'Mask', patch: 'Patch', other: 'Other',
  };

  function typeLabel(type) {
    return Object.prototype.hasOwnProperty.call(LABELS, type) ? LABELS[type] : '';
  }

  // [{ value, label }] for the select
  function typeOptions() {
    return PRODUCT_TYPES.map(function (value) { return { value: value, label: LABELS[value] }; });
  }

  // A type from a form or the database: one of the list, or null (blank, unknown, not a string).
  function parseType(value) {
    return typeof value === 'string' && PRODUCT_TYPES.indexOf(value) !== -1 ? value : null;
  }

  // A guess from the product NAME only (never from the ingredients). The first rule that matches wins, so
  // "Eye Cream" is not a moisturiser and "Cleansing Oil" is a cleanser. null when nothing matches.
  var GUESSES = [
    ['patch', /\bpatch(es)?\b/],
    ['eye-cream', /\beye\b/],
    ['sunscreen', /\b(sunscreen|sun screen|sunblock|sun cream|spf)\b/],
    ['cleanser', /\b(cleanser|cleansing|face wash|facial wash|micellar)\b/],
    ['toner', /\b(toner|toning|tonic)\b/],
    ['essence', /\bessence\b/],
    ['mask', /\b(mask|masque)\b/],
    ['serum', /\b(serum|ampoule)\b/],
    ['treatment', /\b(treatment|spot)\b/],
    ['moisturiser', /\b(moisturi[sz]er|moisturi[sz]ing|cream|lotion|emulsion)\b/],
    ['oil', /\boil\b(?!-free)/],
  ];
  function guessType(name) {
    var text = typeof name === 'string' ? name.toLowerCase() : '';
    for (var i = 0; i < GUESSES.length; i++) {
      if (GUESSES[i][1].test(text)) return GUESSES[i][0];
    }
    return null;
  }

  // The type shown for a product (its icon, its place in the order): the saved one, else a guess from the name, else
  // 'other'. Never saved.
  function displayType(saved, name) {
    return parseType(saved) || guessType(name) || 'other';
  }

  // A prompt only when the saved type is "other" and the NAME suggests a specific type: { type, label }, else null.
  // Never applied automatically: the person presses the button.
  function typePrompt(saved, name) {
    if (saved !== 'other') return null;
    var guess = guessType(name);
    return guess && guess !== 'other' ? { type: guess, label: LABELS[guess] } : null;
  }

  // Display order: the list order; "other", not set and unknown values go last.
  function typeRank(type) {
    var i = PRODUCT_TYPES.indexOf(type);
    return i === -1 || type === 'other' ? PRODUCT_TYPES.length : i;
  }

  // A new array sorted by type; items of the same type keep the order they came in (the routine position).
  // getType(item) says which type an item has.
  function sortByType(items, getType) {
    return items
      .map(function (item, index) { return [item, index]; })
      .sort(function (a, b) { return typeRank(getType(a[0])) - typeRank(getType(b[0])) || a[1] - b[1]; })
      .map(function (pair) { return pair[0]; });
  }

  // Pre-selects the type while a name is typed, until the person picks a type themselves (or when one was already
  // chosen): a manual choice is never overwritten. Returns nothing; does nothing if an element is missing.
  function bindGuess(nameInput, select) {
    if (!nameInput || !select) return;
    var touched = select.value !== '';
    select.addEventListener('change', function () { touched = true; });
    nameInput.addEventListener('input', function () {
      if (touched) return;
      select.value = guessType(nameInput.value) || '';
    });
  }

  return { bindGuess: bindGuess, PRODUCT_TYPES: PRODUCT_TYPES, typeLabel: typeLabel, typeOptions: typeOptions, parseType: parseType, guessType: guessType, typePrompt: typePrompt, typeRank: typeRank, sortByType: sortByType, displayType: displayType };
});
