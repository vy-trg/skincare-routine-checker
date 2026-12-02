// Home page: sends the pasted list to POST /api/analyze and shows the known actives it finds,
// and filters the "Known Actives" panel. Plain JavaScript, no libraries. The pure parts (messages,
// filtering, link checks, timings) live in analyse-helpers.js and are tested in Node.
(function () {
  var H = window.AnalyseHelpers;
  var form = document.getElementById('analyse-form');
  if (!H || !form) return;

  var textarea = document.getElementById('ingredients');
  var button = document.getElementById('analyse-button');
  var errorBox = document.getElementById('analyse-error');
  var results = document.getElementById('results');
  var summary = document.getElementById('results-summary');
  var truncatedBox = document.getElementById('results-truncated');
  var scanNote = document.getElementById('results-scan-note');
  var emptyBox = document.getElementById('results-empty');
  var skeleton = document.getElementById('results-skeleton');
  var list = document.getElementById('results-list');
  var othersBox = document.getElementById('results-others');
  var othersList = document.getElementById('results-others-list');
  var markedBox = document.getElementById('results-marked-box');
  var marked = document.getElementById('results-marked');
  var next = document.getElementById('results-next'); // only on the page for logged-in people
  var saveForm = document.getElementById('save-form'); // logged-in people only
  var guestNote = document.getElementById('save-guest'); // guests only
  var disclaimer = document.getElementById('results-disclaimer'); // the full notice, shown with results
  var live = document.getElementById('status-live');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  var knownActives = [];
  try {
    knownActives = JSON.parse(document.getElementById('actives-data').textContent);
  } catch (e) {
    knownActives = [];
  }
  var knownCategories = H.knownCategories(knownActives); // the categories that have a colour

  var BUTTON_LABEL = button.textContent;
  var analysedText = ''; // the list as it was last analysed (what gets saved, and what a guest keeps)
  var busy = false;
  var controller = null;

  // ------------------------------------------------------------ analysing

  function setBusy(isBusy) {
    busy = isBusy;
    // aria-busy and a text change instead of disabling: a disabled button would drop keyboard focus.
    button.setAttribute('aria-busy', isBusy ? 'true' : 'false');
    button.classList.toggle('is-busy', isBusy);
    button.textContent = isBusy ? 'Analysing…' : BUTTON_LABEL;
  }

  function showError(message, field) {
    errorBox.textContent = message;
    errorBox.hidden = false;
    textarea.setAttribute('aria-invalid', field ? 'true' : 'false');
  }

  function clearError() {
    errorBox.hidden = true;
    errorBox.textContent = '';
    textarea.removeAttribute('aria-invalid');
  }

  function resetResults() {
    list.textContent = '';
    if (othersList) othersList.textContent = '';
    if (othersBox) { othersBox.hidden = true; othersBox.open = false; }
    marked.textContent = '';
    markedBox.hidden = true;
    summary.hidden = true;
    truncatedBox.hidden = true;
    scanNote.hidden = true;
    emptyBox.hidden = true;
    skeleton.hidden = true;
    if (next) next.hidden = true;
    if (saveForm) saveForm.hidden = true;
    if (guestNote) guestNote.hidden = true;
    if (disclaimer) disclaimer.hidden = true;
  }

  function showSkeleton() {
    resetResults();
    results.hidden = false;
    skeleton.hidden = false;
  }

  function fail(message) {
    resetResults();
    results.hidden = true;
    showError(message);
  }

  // text: the list as it was when it was analysed. The positions in data.spans refer to it, so it is kept
  // here and not read again from the box, which the person may have changed since.
  function showResults(data, text) {
    resetResults();
    results.hidden = false;
    var actives = data.actives;

    if (actives.length === 0) {
      emptyBox.textContent = H.emptyMessage(knownActives.length);
      emptyBox.hidden = false;
      live.textContent = 'No known actives found.';
    } else {
      summary.textContent = H.resultsSummary(actives.length);
      summary.hidden = false;
      live.textContent = summary.textContent;
      actives.forEach(function (active, index) {
        list.appendChild(buildRow(active, index));
      });
      showMarked(text, data.spans, actives);
      if (next) next.hidden = false;
    }

    showOthers(data.others);

    analysedText = text;
    if (disclaimer) disclaimer.hidden = false;
    if (saveForm) openSaveForm(text);
    if (guestNote) guestNote.hidden = false;

    if (data.wholeTextScan === true) {
      scanNote.textContent = H.SCAN_NOTE;
      scanNote.hidden = false;
    }

    if (data.truncated === true) {
      truncatedBox.textContent = H.TRUNCATED_MESSAGE;
      truncatedBox.hidden = false;
    }

    // On a narrow screen the results can start below the fold: bring them into view.
    if (results.getBoundingClientRect().top > window.innerHeight * 0.6) {
      results.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
    }
  }

  // Other Ingredients: a plain list (name, then the functions CosIng gives, then the CosIng page). Text nodes only.
  function showOthers(others) {
    if (!othersBox || !othersList || !Array.isArray(others) || others.length === 0) return;
    others.forEach(function (other) {
      var item = el('li', 'others__item');
      var nameHref = H.safeHref(other.sourceUrl);
      if (nameHref) {
        var nameLink = el('a', 'others__name', other.name);
        nameLink.href = nameHref;
        nameLink.target = '_blank';
        nameLink.rel = 'noopener noreferrer';
        nameLink.setAttribute('aria-label', other.name + ' on CosIng (opens in a new tab)');
        item.appendChild(nameLink);
      } else {
        item.appendChild(el('span', 'others__name', other.name));
      }
      // At most 3 functions first, in CosIng's order; "+N more" shows the rest (none is ever dropped).
      var parts = H.splitFunctions(other.functions, 3);
      if (parts.shown !== '') {
        var fn = el('span', 'others__functions', parts.shown);
        if (parts.more > 0) {
          var rest = el('span', 'others__rest', ', ' + parts.rest);
          rest.id = 'others-rest-' + other.id;
          rest.hidden = true;
          var more = el('button', 'others__more', '+' + parts.more + ' more');
          more.type = 'button';
          more.setAttribute('aria-expanded', 'false');
          more.setAttribute('aria-controls', rest.id);
          more.addEventListener('click', function () {
            var open = rest.hidden;
            rest.hidden = !open;
            more.setAttribute('aria-expanded', open ? 'true' : 'false');
            more.textContent = open ? 'Show fewer' : '+' + parts.more + ' more';
          });
          fn.appendChild(rest);
          fn.appendChild(document.createTextNode(' '));
          fn.appendChild(more);
        }
        item.appendChild(fn);
      }
      othersList.appendChild(item);
    });
    var countEl = document.getElementById('results-others-count');
    if (countEl) countEl.textContent = String(others.length);
    othersBox.hidden = false;
  }

  async function analyse(text) {
    if (controller) controller.abort();
    var mine = new AbortController();
    controller = mine;

    clearError();
    setBusy(true);
    showSkeleton();

    try {
      var response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text }),
        signal: mine.signal,
      });

      var data = null;
      try {
        data = await response.json();
      } catch (e) {
        data = null;
      }

      if (!response.ok) return fail(H.errorMessage('http', response.status));
      if (!data || !Array.isArray(data.actives)) return fail(H.errorMessage('parse'));
      showResults(data, text);
    } catch (err) {
      if (err && err.name === 'AbortError') return; // replaced by a newer request
      fail(H.errorMessage('network'));
    } finally {
      if (controller === mine) {
        controller = null;
        setBusy(false);
      }
    }
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (busy) return;
    if (textarea.value.trim() === '') {
      resetResults();
      results.hidden = true;
      showError(H.errorMessage('empty'), true);
      textarea.focus();
      return;
    }
    analyse(textarea.value); // the text stays in the box whatever happens
  });

  textarea.addEventListener('input', function () {
    if (!errorBox.hidden) clearError();
  });

  // ------------------------------------------------------------ saving (logged-in people)
  // The form is a normal POST to /products (redirects to the product list), so it still works if this script fails.
  // Here it is sent with fetch instead, so the results stay on screen. The server answers JSON because of the Accept header.

  var saveName = document.getElementById('save-name');
  var saveIngredients = document.getElementById('save-ingredients');
  var saveError = document.getElementById('save-error');
  var saveType = document.getElementById('save-type');
  var saveButton = document.getElementById('save-button');
  if (window.ProductTypes && saveName) window.ProductTypes.bindGuess(saveName, saveType);
  var SAVE_LABEL = saveButton ? saveButton.textContent : '';
  var saving = false;
  var saved = false;

  function saveFailed(message) {
    saveError.textContent = message;
    saveError.hidden = false;
    saveName.setAttribute('aria-invalid', 'true');
  }

  function openSaveForm(text) {
    saveIngredients.value = text;
    saveName.value = '';
    if (saveType) saveType.value = '';
    saveError.hidden = true;
    saveName.removeAttribute('aria-invalid');
    saved = false;
    saveButton.textContent = SAVE_LABEL;
    saveButton.removeAttribute('aria-disabled');
    saveForm.hidden = false;
  }

  function csrfField() {
    return saveForm.elements._csrf.value;
  }

  async function save() {
    var name = saveName.value.trim();
    if (name === '') {
      saveFailed('Give this product a name so you can find it later.');
      saveName.focus();
      return;
    }
    saving = true;
    saveError.hidden = true;
    saveName.removeAttribute('aria-invalid');
    saveButton.textContent = 'Saving…';
    saveButton.setAttribute('aria-busy', 'true');
    try {
      var response = await fetch('/products', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({ _csrf: csrfField(), name: name, type: saveType ? saveType.value : '', ingredients: saveIngredients.value }),
      });
      var data = null;
      try {
        data = await response.json();
      } catch (e) {
        data = null;
      }
      if (response.status === 201 && data && typeof data.id === 'number') {
        saved = true;
        saveButton.textContent = 'Saved';
        saveButton.setAttribute('aria-disabled', 'true');
        showSavedToast(data);
        return;
      }
      saveButton.textContent = SAVE_LABEL;
      if (response.status === 400 && data) return saveFailed(H.saveErrorMessage(data.errors));
      // 403 (the form expired) or a redirect to the log in page: the session ended
      saveFailed('Your session ended. Please reload the page and log in again. Your list is kept in the box above.');
    } catch (err) {
      saveButton.textContent = SAVE_LABEL;
      saveFailed('We could not reach the server. Please check your connection and try again.');
    } finally {
      saving = false;
      saveButton.removeAttribute('aria-busy');
    }
  }

  if (saveForm) {
    saveForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (saving || saved) return;
      save();
    });
  }

  // ------------------------------------------------------------ toast after saving

  var toast = document.getElementById('toast');
  var toastText = document.getElementById('toast-text');
  var toastActions = document.getElementById('toast-actions');
  var toastTimer = null;

  function holdToast() {
    window.clearTimeout(toastTimer);
  }
  function beginToast() {
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.hidden = true;
    }, 10000);
  }
  if (toast) {
    // Never take the toast away from someone who is using it
    toast.addEventListener('mouseenter', holdToast);
    toast.addEventListener('focusin', holdToast);
    toast.addEventListener('mouseleave', beginToast);
    toast.addEventListener('focusout', beginToast);
  }

  function showToast(message, actions) {
    toastText.textContent = message;
    toastActions.textContent = '';
    actions.forEach(function (node) {
      toastActions.appendChild(node);
    });
    toast.hidden = false;
    // room under the page's last content: the toast's height plus 16px (same rule as the routine page)
    document.body.style.setProperty('--toast-space', toast.offsetHeight + 16 + 'px');
    beginToast();
  }

  function showSavedToast(product) {
    var buttons = [['am', 'Add to Morning'], ['pm', 'Add to Evening']].map(function (pair) {
      var b = el('button', 'toast__undo', pair[1]);
      b.type = 'button';
      b.addEventListener('click', function () {
        addToRoutine(product, pair[0], pair[1].replace('Add to ', ''), buttons);
      });
      return b;
    });
    // The opening date is not asked while saving: the edit page is one click away.
    var dateLink = el('a', 'toast__undo', 'Add Opened Date');
    dateLink.href = '/products/' + encodeURIComponent(String(product.id)) + '/edit';
    showToast('Saved ' + product.name, buttons.concat([dateLink]));
  }

  async function addToRoutine(product, period, label, buttons) {
    buttons.forEach(function (b) {
      b.setAttribute('aria-disabled', 'true');
    });
    try {
      var response = await fetch('/routines/' + period + '/items', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({ _csrf: csrfField(), product_id: String(product.id) }),
      });
      var data = await response.json();
      if (!response.ok || !data) throw new Error('not added');
      var link = el('a', 'toast__undo', 'View Routine');
      link.href = '/routines/' + period;
      showToast('Added to ' + label, [link]);
    } catch (err) {
      buttons.forEach(function (b) {
        b.removeAttribute('aria-disabled');
      });
      toastText.textContent = 'Could not add it. Try again, or use the Routines page.';
    }
  }

  // ------------------------------------------------------------ guests keep their list through sign-up

  function store(key, value) {
    try {
      if (value === null) window.sessionStorage.removeItem(key);
      else window.sessionStorage.setItem(key, value);
    } catch (e) {
      // storage blocked (private mode): the list is simply not kept
    }
  }
  function read(key) {
    try {
      return window.sessionStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-keep-list]'), function (link) {
    link.addEventListener('click', function () {
      store(H.PENDING_KEY, H.encodePending(analysedText, Date.now()));
    });
  });

  // Back from sign-up (logged in now): put the list back in the box and analyse it again
  if (saveForm) {
    var pending = H.decodePending(read(H.PENDING_KEY), Date.now());
    store(H.PENDING_KEY, null);
    if (pending !== null) {
      textarea.value = pending;
      analyse(pending);
    }
  }

  // ------------------------------------------------------------ result rows

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // The pasted list with each recognised item in a <mark>. Built only from text nodes and textContent,
  // so nothing typed can become HTML. The colour comes from data-category (style.css decides blue or orange).
  function showMarked(text, spans, actives) {
    var categoryOf = {};
    actives.forEach(function (active) {
      categoryOf[active.id] = active.category;
    });
    H.highlightSegments(text, spans).forEach(function (piece) {
      if (piece.id === null) {
        marked.appendChild(document.createTextNode(piece.text));
        return;
      }
      var node = el('mark', '', piece.text);
      var key = H.categoryKey(categoryOf[piece.id], knownCategories);
      if (key) node.dataset.category = key;
      marked.appendChild(node);
    });
    markedBox.hidden = false;
  }

  // A category chip, coloured through data-category (the colour map is in style.css). Text only.
  function chip(text, category) {
    var node = el('span', 'chip', text);
    var key = H.categoryKey(category, knownCategories);
    if (key) node.dataset.category = key;
    return node;
  }

  // One <details> per active. Everything is added with textContent, never as HTML.
  function buildRow(active, index) {
    var row = el('li', 'active');
    row.style.setProperty('--delay', H.staggerDelay(index) + 'ms');

    var details = el('details', 'active__details');
    details.dataset.open = 'false';

    var head = el('summary', 'active__head');
    head.appendChild(el('span', 'active__name', active.name));
    head.appendChild(chip(H.categoryLabel(active.category), active.category));
    if (active.strength && typeof active.strength.text === 'string') head.appendChild(el('span', 'strength', active.strength.text));
    head.appendChild(el('span', 'active__chevron'));
    details.appendChild(head);

    var body = el('div', 'active__body');
    body.appendChild(el('p', 'active__summary', active.summary));
    if (active.strengthNote && typeof active.strengthNote.text === 'string') {
      body.appendChild(el('p', 'active__summary', active.strengthNote.text + ' Source: ' + (active.strengthNote.sourceName || 'source') + '.'));
    }
    if (active.strength || active.strengthNote) body.appendChild(el('p', 'active__label-line', 'Follow the label for how much and how often to use it.'));
    if (active.startNote && typeof active.startNote.text === 'string') {
      var note = el('p', 'active__summary active__start', active.startNote.text);
      var noteHref = active.startNote.ownLink ? H.safeHref(active.startNote.sourceUrl) : null;
      if (noteHref) {
        var noteLink = el('a', 'active__source', 'Source: ' + (active.startNote.sourceName || 'source'));
        noteLink.href = noteHref; noteLink.target = '_blank'; noteLink.rel = 'noopener noreferrer';
        note.appendChild(document.createTextNode(' '));
        note.appendChild(noteLink);
      }
      body.appendChild(note);
      body.appendChild(el('p', 'active__label-line', active.startNote.labelLine));
    }
    var href = H.safeHref(active.sourceUrl);
    if (href) {
      var name = typeof active.sourceName === 'string' && active.sourceName !== '' ? active.sourceName : '';
      var link = el('a', 'active__source', name ? 'Source: ' + name : 'Source');
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      // The visible words come first in the name, so voice control ("click Source: DermNet") still works.
      link.setAttribute('aria-label', (name ? 'Source: ' + name : 'Source') + ' for ' + active.name + ' (opens in a new tab)');
      body.appendChild(link);
    }
    details.appendChild(body);

    row.appendChild(details);
    enhanceAccordion(details, head);
    return row;
  }

  // ------------------------------------------------------------ accordion motion
  // Without JavaScript, or with reduced motion, <details> simply opens and closes instantly.
  // Otherwise the height is animated: ease-out, 200ms to open, 160ms (20% faster) to close, no bounce.
  // Enter and Space on the summary fire a click, so the keyboard goes through here too.

  function enhanceAccordion(details, head) {
    var animation = null;
    var opening = false;
    var closing = false;

    function finish(open) {
      details.open = open;
      details.dataset.open = open ? 'true' : 'false';
      details.style.height = '';
      details.style.overflow = '';
      animation = null;
      opening = false;
      closing = false;
    }

    function run(open) {
      // Start from the height it has right now, so a click in the middle of an animation reverses smoothly.
      var start = details.getBoundingClientRect().height;
      if (animation) animation.cancel();

      details.style.overflow = 'hidden';
      details.style.height = start + 'px';
      details.dataset.open = open ? 'true' : 'false';
      if (open) details.open = true;
      var end = open ? details.scrollHeight : head.offsetHeight;

      opening = open;
      closing = !open;
      animation = details.animate(
        { height: [start + 'px', end + 'px'] },
        { duration: H.accordionDuration(open), easing: 'ease-out' },
      );
      var mine = animation;
      mine.onfinish = function () {
        if (animation === mine) finish(open);
      };
    }

    head.addEventListener('click', function (event) {
      if (reduceMotion.matches || typeof details.animate !== 'function') return; // native, instant
      event.preventDefault();
      run(closing || !details.open);
    });

    // Keeps the chevron right when the browser toggles it by itself (reduced motion, find in page).
    details.addEventListener('toggle', function () {
      if (!animation) details.dataset.open = details.open ? 'true' : 'false';
    });
  }

  // ------------------------------------------------------------ Known Actives panel

  var search = document.getElementById('known-search');
  var knownList = document.getElementById('known-list');
  var knownStatus = document.getElementById('known-status');

  if (search && knownList && knownStatus) {
    var rows = {};
    Array.prototype.forEach.call(knownList.children, function (item) {
      rows[item.getAttribute('data-id')] = item;
    });

    // Each item opens like a result row (same accordion motion).
    Array.prototype.forEach.call(knownList.querySelectorAll('.active__details'), function (details) {
      enhanceAccordion(details, details.querySelector('.active__head'));
    });

    search.addEventListener('input', function () {
      var matches = H.filterActives(knownActives, search.value);
      var shown = {};
      matches.forEach(function (active) {
        shown[active.id] = true;
      });
      Object.keys(rows).forEach(function (id) {
        rows[id].hidden = !shown[id];
      });
      knownStatus.textContent = H.filterStatus(matches.length, knownActives.length, search.value);
      // While filtering, every match is shown (the 8-row limit on narrow screens is for the full list only)
      knownList.classList.toggle('is-filtering', search.value.trim() !== '');
      knownList.scrollTop = 0;
    });

    // Narrow screens: 8 rows until "Show All". The classes only act below 768px (style.css).
    var more = document.getElementById('known-more');
    var panel = document.getElementById('known');
    if (more && panel) {
      panel.classList.add('known--js');
      more.hidden = false;
      more.addEventListener('click', function () {
        var open = knownList.classList.toggle('is-open');
        more.setAttribute('aria-expanded', open ? 'true' : 'false');
        more.textContent = open ? 'Show Fewer' : 'Show All ' + knownActives.length;
      });
    }
  }
})();
