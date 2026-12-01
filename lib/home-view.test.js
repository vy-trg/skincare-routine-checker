// Renders the real views/home.ejs with sample data: no database, no server, no browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ejs = require('ejs');
const actives = require('../data/actives.json');
const { categoryLabel } = require('../public/analyse-helpers');

const view = path.join(__dirname, '..', 'views', 'home.ejs');
const { knownActivesList } = require('./known-actives');
const known = knownActivesList(actives);
const { typeOptions } = require('../public/product-types');
const render = (currentUser) => ejs.renderFile(view, { title: 'Test', actives: known, categoryLabel, typeOptions: typeOptions(), paoChoices: [3, 6, 12], currentUser, csrfToken: () => 'tok' });

test('home view: "No account needed." is shown to guests, under the Analyse button, and not to people who are logged in', async () => {
  const guest = await render(null);
  assert.match(guest, /id="analyse-button"[^]*?<\/button>\s*<p class="field__hint analyse__note">No account needed\.<\/p>/);
  const member = await render({ id: 1, email: 'a@b.co', display_name: 'A' });
  assert.doesNotMatch(member, /No account needed/);
});

test('home view: there is a hidden place for the marked list, above the result list', async () => {
  const html = await render(null);
  const marked = html.indexOf('id="results-marked"');
  assert.ok(marked > -1);
  assert.ok(marked < html.indexOf('id="results-list"'), 'the marked list comes before the accordion');
  assert.match(html, /<div id="results-marked-box" hidden>/);
  assert.doesNotMatch(html, /id="results-chips"/);
});

test('home view: the wordmark is "Tap &amp; Pat" (ampersand escaped), with the page title suffix unchanged', async () => {
  const html = await render(null);
  assert.match(html, /class="masthead__name" href="\/" aria-label="Tap &amp; Pat"><span class="masthead__text">Tap <svg class="masthead__amp"[^>]*aria-hidden="true"[^>]*><path [^>]*fill="none"[^>]*stroke="currentColor"[^>]*stroke-linecap="round"[^>]*stroke-linejoin="round"[^>]*\/><\/svg> Pat<\/span>/);
  assert.doesNotMatch(html.slice(html.indexOf('masthead__text'), html.indexOf('masthead__star')), /&amp;<\/span>/, 'the ampersand is a drawing, not a letter');
  assert.doesNotMatch(html, /take it easy/);
  assert.match(html, /<title>Test · Skincare routine checker<\/title>/);
});

test('home view: the hero has the hand-lettered headline and the placeholder drawings, and exactly one margin note', async () => {
  const html = await render(null);
  assert.match(html, /<h1 class="home__headline">what's in the<br>bottle\?<\/h1>/);
  assert.match(html, /class="hero__blob" src="\/illustrations\/blob\.svg" alt=""/);
  assert.match(html, /class="doodle hero__bottle" src="\/illustrations\/bottle-1\.svg" alt=""/);
  assert.match(html, /class="doodle hero__star" src="\/illustrations\/star\.svg" alt=""/);
  assert.equal((html.match(/class="margin-note"/g) || []).length, 1);
});

test('home view: every row of the Known Actives panel has a category chip with its colour', async () => {
  const html = await render(null);
  for (const category of new Set(known.map((a) => a.category))) {
    assert.match(html, new RegExp(`<span class="chip" data-category="${category}">`), category);
  }
  const rows = html.match(/<li class="known__item"/g) || [];
  const chips = html.match(/<li class="known__item"[^]*?<span class="chip" data-category=/g) || [];
  assert.equal(rows.length, known.length);
  assert.equal(chips.length, known.length);
});

test('home view: the old tag class is gone', async () => {
  assert.doesNotMatch(await render(null), /class="tag"/);
});

test('home view: Known Actives has no count line until filtering, and a Show All button (hidden until JavaScript runs)', async () => {
  const html = await render(null);
  assert.match(html, /<p id="known-status" class="field__hint" aria-live="polite"><\/p>/);
  assert.match(html, new RegExp(`<button type="button" id="known-more"[^>]*aria-expanded="false"[^>]*aria-controls="known-list" hidden>Show All ${known.length}</button>`));
  assert.match(html, /<section class="known" id="known"/);
});

test('home view: logged in people get a save form under the results, with the CSRF token and a hidden list field', async () => {
  const html = await render({ id: 1, email: 'a@b.co', display_name: 'A' });
  const form = html.slice(html.indexOf('<form id="save-form"'), html.indexOf('</form>', html.indexOf('<form id="save-form"')));
  assert.match(form, /method="post" action="\/products"/);
  assert.match(form, /name="_csrf" value="tok"/);
  assert.match(form, /<input type="hidden" name="ingredients" id="save-ingredients">/);
  assert.match(form, /<label for="save-name">Product Name<\/label>/);
  assert.match(form, /maxlength="100"/);
  assert.match(form, />Save to My Products<\/button>/);
  assert.match(form, / hidden>/, 'hidden until there are results');
  assert.doesNotMatch(html, /Create an account/);
  assert.match(html, /<div class="toast" id="toast" role="status" hidden>/);
});

test('home view: guests are told to create an account to save, with both links kept for the pasted list', async () => {
  const html = await render(null);
  assert.match(html, /<a href="\/register" data-keep-list>Create an account<\/a> to save this product\./);
  assert.match(html, /<a href="\/login" data-keep-list>Log in<\/a>/);
  assert.doesNotMatch(html, /id="save-form"/);
  assert.doesNotMatch(html, /id="toast"/);
});

test('home view: "Your Account" is no longer on the home page', async () => {
  const member = await render({ id: 1, email: 'a@b.co', display_name: 'A', skin_type: 'dry' });
  assert.doesNotMatch(member, /Your Account|Signed in as|Skin type/);
});

test('nav: Home comes first for guests and members, and is marked on the home page only', async () => {
  const links = (html) => [...html.slice(html.indexOf('<nav'), html.indexOf('</nav>')).matchAll(/<a href="([^"]*)"([^>]*)>([^<]*)<\/a>/g)].map((m) => [m[3], m[1], m[2].trim()]);
  assert.deepEqual(links(await render(null)), [['Home', '/', 'aria-current="page"'], ['Help', '/help', ''], ['Log In', '/login', ''], ['Create Account', '/register', '']]);
  const member = await render({ id: 1, email: 'a@b.co' });
  assert.deepEqual(links(member).map((l) => l[0]), ['Home', 'Products', 'Routines', 'Help', 'Account'], 'at most five items');
  assert.doesNotMatch(member.slice(member.indexOf('<nav'), member.indexOf('</nav>')), /Log Out|<form/, 'Log Out lives on the account page');
  const other = await ejs.renderFile(path.join(__dirname, '..', 'views', 'login.ejs'), { title: 'Log In', errors: {}, values: {}, currentUser: null, csrfToken: () => 'tok' });
  assert.doesNotMatch(other, /aria-current="page">Home/);
  assert.match(other, /<a href="\/">Home<\/a>/);
});

test('disclaimer: the full box is on the home page only inside the hidden results notice, never before analysis', async () => {
  const html = await render(null);
  const box = html.indexOf('class="disclaimer"');
  assert.ok(box > -1);
  assert.equal((html.match(/class="disclaimer"/g) || []).length, 1);
  assert.match(html.slice(html.lastIndexOf('<div', box) - 5, box), /<div id="results-disclaimer" hidden>\s*<aside $/);
});

test('footer: there is no footer line; the full box is only on home results, Routines and Help', async () => {
  const foot = await ejs.renderFile(path.join(__dirname, '..', 'views', 'partials', 'foot.ejs'));
  assert.doesNotMatch(foot, /footer|medical advice/);
  assert.doesNotMatch(await render(null), /General information only, not medical advice\./);
});

test('disclaimer: Products and Account do not carry the full box, and Products uses the same hint as the home page', async () => {
  const products = await ejs.renderFile(path.join(__dirname, '..', 'views', 'products.ejs'), { title: 'My Products', products: [], errors: {}, values: {}, saved: null, typeOptions: typeOptions(), paoChoices: [3, 6, 12], currentUser: { id: 1, email: 'a@b.co' }, csrfToken: () => 'tok' });
  assert.doesNotMatch(products, /class="disclaimer"/);
  assert.match(products, /<p class="field__hint">Paste the list as printed on the label\. Commas, semicolons and line breaks all work\.<\/p>/);
  const account = await ejs.renderFile(path.join(__dirname, '..', 'views', 'account.ejs'), { title: 'Account', currentUser: { id: 1, email: 'a@b.co', display_name: 'A' }, summaryText: '0 products · 0 in Morning · 0 in Evening', skinTypes: ['dry'], errors: {}, notice: null, values: { display_name: 'A', skin_type: '', skin_type_other: '' }, csrfToken: () => 'tok' });
  assert.doesNotMatch(account, /class="disclaimer"/);
  assert.doesNotMatch(account, /medical advice/);
});

test('home view: the save form has the Product Type select', async () => {
  const html = await render({ id: 1, email: 'a@b.co' });
  assert.match(html, /<select id="save-type" name="type">/);
  assert.match(html, /<script src="\/product-types\.js"><\/script>/);
  assert.doesNotMatch(await render(null), /save-type/);
});

test('home view: each Known Actives item is a disclosure with the family, one sentence and the source; a sourced time only where a source gives one', async () => {
  const html = await render(null);
  assert.equal((html.match(/<li class="known__item"[^]*?<details class="active__details"/g) || []).length, known.length);
  const item = (id) => new RegExp('<li class="known__item" data-id="' + id + '">[^]*?</li>').exec(html)[0];
  const glycolic = known.find((a) => a.timing);
  assert.ok(glycolic, 'at least one active has a sourced time');
  const open = item(glycolic.id);
  assert.match(open, /<summary class="active__head">[^]*class="chip" data-category=/);
  assert.match(open, /class="active__summary"/);
  assert.match(open, /Suggested: (Morning|Evening)\./);
  assert.match(open, /rel="noopener noreferrer"[^>]*>Source: /);
  const none = known.find((a) => !a.timing);
  assert.doesNotMatch(item(none.id), /Suggested:|No Set Time/);
});

test('home: Known Actives shows the start note and the fixed label line only for actives that have one', async () => {
  const html = await render(null);
  assert.match(html, /For acne, DermNet describes starting every second night[^<]*<\/p>\s*<p class="active__label-line">Follow the label for how much and how often to use it\.<\/p>/);
  assert.equal((html.match(/<p class="active__label-line">/g) || []).length, 2, 'benzoyl peroxide and azelaic acid only');
});

test('home.js: after saving, the toast also offers Add Opened Date, linking to that product\'s edit page', () => {
  const js = require('node:fs').readFileSync(path.join(__dirname, '..', 'public', 'home.js'), 'utf8');
  assert.match(js, /'Add Opened Date'/);
  assert.match(js, /'\/products\/' \+ encodeURIComponent\(String\(product\.id\)\) \+ '\/edit'/);
});

test('products.js: sorting applies on change and the Apply button is hidden with JavaScript', () => {
  const js = require('node:fs').readFileSync(path.join(__dirname, '..', 'public', 'products.js'), 'utf8');
  assert.match(js, /sortApply\.hidden = true/);
  assert.match(js, /addEventListener\('change', function \(\) \{ sortForm\.submit\(\); \}\)/);
});
