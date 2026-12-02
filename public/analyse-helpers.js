// Pure helpers for the home page. No DOM, no network, no database.
// This one file runs in the browser (it sets window.AnalyseHelpers) and in Node (module.exports),
// so the tests in lib/analyse-helpers.test.js exercise the very code the page uses.
// Everything in public/ is served to anyone, so keep tests and secrets out of this folder.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.AnalyseHelpers = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var OPEN_MS = 200; // accordion opens with ease-out
  var CLOSE_MS = 160; // closing is 20% faster than opening
  var STAGGER_MS = 30; // delay between result rows
  var STAGGER_MAX_ROWS = 12; // later rows appear together so a long list never makes people wait

  var CATEGORY_LABELS = {
    aha: 'AHA',
    bha: 'BHA',
    pha: 'PHA',
    'vitamin-c': 'Vitamin C',
    'benzoyl-peroxide': 'Benzoyl Peroxide',
    'hydration-and-barrier': 'Hydration and Barrier',
  };

  // "vitamin-c" -> "Vitamin C", "aha" -> "AHA", unknown "some-new-one" -> "Some New One".
  function categoryLabel(id) {
    if (typeof id !== 'string' || id === '') return '';
    if (Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, id)) return CATEGORY_LABELS[id];
    return id
      .split('-')
      .filter(Boolean)
      .map(function (word) {
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }

  // The category ids found in a list of actives, each once, in the order first seen. The page uses
  // this to know which categories have a colour (the data decides, nothing is typed in twice).
  function knownCategories(actives) {
    var seen = [];
    if (!Array.isArray(actives)) return seen;
    actives.forEach(function (active) {
      var id = active && active.category;
      if (typeof id === 'string' && id !== '' && seen.indexOf(id) === -1) seen.push(id);
    });
    return seen;
  }

  // The value for a data-category attribute: the id itself when it is one of the known categories,
  // otherwise '' (a neutral chip). Anything else never reaches an attribute.
  function categoryKey(id, known) {
    if (typeof id !== 'string' || !Array.isArray(known)) return '';
    return known.indexOf(id) === -1 ? '' : id;
  }

  // Lowercase, and treat hyphens (including Unicode dashes) and runs of spaces as one space,
  // like the server does when it matches ingredient names.
  function normalize(text) {
    return String(text)
      .toLowerCase()
      .replace(/[\s\-‐-―−]+/g, ' ')
      .trim();
  }

  // Which known actives match what the person typed? Every word typed must appear somewhere in
  // the active's name, INCI aliases, id or category label, in any order. An empty query keeps
  // everything. Returns a new array of the same objects, in the original order; never changes input.
  function filterActives(actives, query) {
    if (!Array.isArray(actives)) return [];
    var words = normalize(typeof query === 'string' ? query : '')
      .split(' ')
      .filter(Boolean);
    if (words.length === 0) return actives.slice();

    return actives.filter(function (active) {
      if (typeof active !== 'object' || active === null) return false;
      var aliases = Array.isArray(active.inciAliases) ? active.inciAliases : [];
      var haystack = normalize(
        [active.name, active.id, categoryLabel(active.category), active.category]
          .concat(aliases)
          .filter(function (part) {
            return typeof part === 'string';
          })
          .join(' '),
      );
      return words.every(function (word) {
        return haystack.indexOf(word) !== -1;
      });
    });
  }

  // Shown under the search box only while filtering: "3 of 28", or "No known actives match "xyz"." Nothing otherwise
  // (the panel's intro already says how many actives we know).
  function filterStatus(shown, total, query) {
    var typed = typeof query === 'string' ? query.trim() : '';
    if (typed === '') return '';
    if (shown === 0) {
      return 'No known actives match "' + typed + '". Try a shorter name, such as "retin" or "acid".';
    }
    return shown + ' of ' + total;
  }

  function resultsSummary(count) {
    return count === 1 ? 'Found 1 known active.' : 'Found ' + count + ' known actives.';
  }

  function emptyMessage(totalKnown) {
    return (
      'No known actives found. We currently recognise ' +
      totalKnown +
      " actives, so this doesn't mean the product has none. " +
      'Check that you pasted the full ingredient list, separated by commas.'
    );
  }

  var TRUNCATED_MESSAGE =
    'Only the first 5,000 characters were checked. Paste the rest in a second pass to check it too.';

  // Messages for everything that can go wrong. Each one says what happened without blaming the
  // person, how to fix it, and that the pasted text is still there.
  // kind: 'empty' | 'network' | 'http' (with status) | 'parse'
  function errorMessage(kind, status) {
    if (kind === 'empty') {
      return 'Paste an ingredient list first, then press Analyse Ingredients.';
    }
    if (kind === 'network') {
      return "We couldn't reach the server. Check your connection and try again. Your list is still here.";
    }
    if (kind === 'http' && status === 413) {
      return 'That list is too large to send. Paste just the ingredient list from the label and try again. Your text is still here.';
    }
    if (kind === 'http' && status === 400) {
      return "We couldn't read that list. Paste it as plain text and try again. Your text is still here.";
    }
    return 'Something went wrong on our side. Please try again in a moment. Your list is still here.';
  }

  // Only https links are put on the page (the Source links).
  function safeHref(url) {
    if (typeof url !== 'string' || url.indexOf('https://') !== 0) return null;
    try {
      return new URL(url).href;
    } catch (e) {
      return null;
    }
  }

  // Cuts the pasted text into pieces so the page can mark the recognised items: [{ text, id }], where id is
  // the active's id for a marked piece and null for the text between. Joining the texts always gives back
  // the original text. Spans that are out of range, not whole numbers, empty or overlapping an earlier one
  // are skipped, so bad input can never lose or repeat a character.
  function highlightSegments(text, spans) {
    if (typeof text !== 'string') return [];
    var list = Array.isArray(spans) ? spans.slice() : [];
    var valid = list.filter(function (span) {
      return (
        span !== null &&
        typeof span === 'object' &&
        Number.isInteger(span.start) &&
        Number.isInteger(span.end) &&
        span.start >= 0 &&
        span.end > span.start &&
        span.end <= text.length
      );
    });
    valid.sort(function (a, b) {
      return a.start - b.start;
    });

    var pieces = [];
    var cursor = 0;
    valid.forEach(function (span) {
      if (span.start < cursor) return;
      if (span.start > cursor) pieces.push({ text: text.slice(cursor, span.start), id: null });
      pieces.push({ text: text.slice(span.start, span.end), id: typeof span.id === 'string' ? span.id : null });
      cursor = span.end;
    });
    if (cursor < text.length) pieces.push({ text: text.slice(cursor), id: null });
    return pieces;
  }

  function accordionDuration(opening) {
    return opening ? OPEN_MS : CLOSE_MS;
  }

  // Delay in ms before result row `index` (0-based) appears.
  function staggerDelay(index) {
    if (typeof index !== 'number' || !(index >= 0)) return 0;
    return Math.min(Math.floor(index), STAGGER_MAX_ROWS) * STAGGER_MS;
  }

  // A guest who clicks "Create an account" or "Log in" keeps the list they pasted: the page stores it in
  // sessionStorage (this tab only, gone when the tab closes) and, after sign-up, puts it back and analyses it again.
  // The server never sees it, and no session row is written for guests.
  var PENDING_KEY = 'tap-pat-pending-list';
  var PENDING_MAX_AGE_MS = 60 * 60 * 1000; // one hour
  var PENDING_MAX_CHARS = 5000; // the analyser only reads this much

  // text -> the string to store, or null when there is nothing worth keeping.
  function encodePending(text, now) {
    if (typeof text !== 'string' || text.trim() === '' || typeof now !== 'number') return null;
    return JSON.stringify({ text: text.slice(0, PENDING_MAX_CHARS), savedAt: now });
  }

  // The stored string -> the list to put back, or null (nothing stored, damaged, too old, from the future).
  function decodePending(raw, now) {
    if (typeof raw !== 'string' || typeof now !== 'number') return null;
    var data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return null;
    }
    if (typeof data !== 'object' || data === null) return null;
    if (typeof data.text !== 'string' || data.text.trim() === '' || data.text.length > PENDING_MAX_CHARS) return null;
    if (typeof data.savedAt !== 'number' || data.savedAt > now || now - data.savedAt > PENDING_MAX_AGE_MS) return null;
    return data.text;
  }

  // What the save form can show when the server answers 400 with { errors: { name, ingredients } }.
  function saveErrorMessage(errors) {
    if (typeof errors !== 'object' || errors === null) return 'We could not save this product. Please try again.';
    var first = typeof errors.name === 'string' && errors.name !== '' ? errors.name : errors.ingredients;
    return typeof first === 'string' && first !== '' ? first : 'We could not save this product. Please try again.';
  }

  // CosIng lists functions in capitals ("SKIN CONDITIONING - EMOLLIENT"). They are shown in CosIng's own words, only with
  // the capitals taken down: "Skin conditioning - emollient". Anything that is not a non-empty string is skipped.
  function formatFunctions(list) {
    if (!Array.isArray(list)) return '';
    return list
      .filter(function (f) { return typeof f === 'string' && f.trim() !== ''; })
      .map(function (f) { var s = f.trim().toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); })
      .join(', ');
  }

  // At most `max` functions (CosIng's order) are shown first; the rest are kept, never dropped, and revealed on request.
  // Returns { shown, rest, more }: shown and rest are formatted text, more is how many are in rest.
  function splitFunctions(list, max) {
    var valid = Array.isArray(list)
      ? list.filter(function (f) { return typeof f === 'string' && f.trim() !== ''; })
      : [];
    var limit = Number.isInteger(max) && max > 0 ? max : 3;
    return {
      shown: formatFunctions(valid.slice(0, limit)),
      rest: formatFunctions(valid.slice(limit)),
      more: Math.max(0, valid.length - limit),
    };
  }

  var SCAN_NOTE = "Your list didn't use commas, so we searched the whole text.";

  return {
    PENDING_KEY: PENDING_KEY,
    PENDING_MAX_AGE_MS: PENDING_MAX_AGE_MS,
    encodePending: encodePending,
    decodePending: decodePending,
    saveErrorMessage: saveErrorMessage,
    SCAN_NOTE: SCAN_NOTE,
    formatFunctions: formatFunctions,
    splitFunctions: splitFunctions,
    OPEN_MS: OPEN_MS,
    CLOSE_MS: CLOSE_MS,
    STAGGER_MS: STAGGER_MS,
    STAGGER_MAX_ROWS: STAGGER_MAX_ROWS,
    TRUNCATED_MESSAGE: TRUNCATED_MESSAGE,
    categoryLabel: categoryLabel,
    categoryKey: categoryKey,
    knownCategories: knownCategories,
    filterActives: filterActives,
    filterStatus: filterStatus,
    resultsSummary: resultsSummary,
    emptyMessage: emptyMessage,
    errorMessage: errorMessage,
    safeHref: safeHref,
    highlightSegments: highlightSegments,
    accordionDuration: accordionDuration,
    staggerDelay: staggerDelay,
  };
});
