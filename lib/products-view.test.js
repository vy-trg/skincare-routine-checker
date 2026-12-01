// Renders the REAL views/products.ejs with sample data (no database, no server).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ejs = require('ejs');
const { describeProduct } = require('./product-info');

const view = path.join(__dirname, '..', 'views', 'products.ejs');
const product = (id, name, ingredients) => ({ id, name, ingredients, info: describeProduct(ingredients) });
const { typeOptions } = require('../public/product-types');
const render = (products) => ejs.renderFile(view, { title: 'My Products', products, sort: 'routine', errors: {}, values: {}, saved: null, typeOptions: typeOptions(), paoChoices: [3, 6, 12], currentUser: { id: 1 }, csrfToken: () => 'tok-9' });

test('products view: empty state says what to do next and has no search box', async () => {
  const html = await render([]);
  assert.match(html, /No products yet\./);
  assert.match(html, /<a href="\/">analyse a label on the home page<\/a>/);
  assert.doesNotMatch(html, /Search Products/);
});

test('products view: each product has an icon, chips, a time, What\'s Inside? and Ingredients; the search starts hidden', async () => {
  const html = await render([product(1, 'Toner', 'Aqua, Glycolic Acid'), product(2, 'Plain Cream', 'Aqua')]);
  assert.match(html, /<div class="field products__search" id="product-search-field" hidden>/);
  assert.match(html, /<label for="product-search">Search Products<\/label>/);
  const items = html.split('<li class="list__item product"').slice(1);
  assert.equal(items.length, 2);
  assert.match(items[0], /data-name="Toner"/);
  assert.match(items[0], /<span class="product-icon" aria-hidden="true"><img class="doodle" src="\/illustrations\/type-other\.svg"/);
  assert.match(items[0], /Suggested: Evening/);
  assert.match(items[0], /What's Inside\?/);
  assert.doesNotMatch(items[0], /<summary>Ingredients<\/summary>/, 'one disclosure only');
  assert.equal((items[0].match(/<details/g) || []).length, 1);
  assert.ok(items[0].indexOf('inside__item') < items[0].indexOf('<h4 class="inside__sub">Ingredients</h4>'), 'actives first, then the full list');
  assert.match(items[0], /<p class="ingredients">Aqua, Glycolic Acid<\/p>/);
  assert.match(items[1], /class="timing__label timing__label--none">No Set Time/);
  assert.doesNotMatch(items[0], /timing__label--none/);
  assert.match(items[1], /No Set Time/);
  assert.match(items[1], /We don(?:'|&#39;)t know enough about this product to suggest a time\./);
  assert.match(html, /<script src="\/products\.js"><\/script>/);
});

test('products view: names are escaped, delete forms carry the CSRF field', async () => {
  const html = await render([product(1, '<b>x</b>', 'Aqua')]);
  assert.doesNotMatch(html, /<b>x<\/b>/);
  assert.match(html, /data-name="&lt;b&gt;x&lt;\/b&gt;"/);
  const forms = html.match(/<form method="post"/g).length;
  assert.equal((html.match(/name="_csrf" value="tok-9"/g) || []).length, forms);
});

test('products view: the add form has the Product Type select with Not Set first, marked optional, and the type shows on the product', async () => {
  const html = await render([{ ...product(1, 'Night Serum', 'Aqua'), typeName: 'Serum' }]);
  const select = /<select id="type" name="type">[^]*?<\/select>/.exec(html)[0];
  assert.match(select, /<option value="" selected>Not Set<\/option>\s*<option value="cleanser">Cleanser<\/option>/);
  assert.match(select, /<option value="eye-cream">Eye Cream<\/option>/);
  assert.match(html, /Product Type <span class="field__optional">\(Optional\)<\/span>/);
  assert.match(html, /<span class="list__meta">Serum<\/span>/);
  assert.match(html, /<a class="button button--quiet button--small" href="\/products\/1\/edit" aria-label="Edit Night Serum">Edit<\/a>/);
});

test('products view: Edit and Delete are one row at the bottom of the card, inside the same column as the name', async () => {
  const html = await render([product(1, 'Night Serum', 'Aqua, Niacinamide')]);
  const card = html.split('<li class="list__item product"')[1];
  const main = /<div class="list__main">([^]*)<\/div>\s*<\/li>/.exec(card)[1];
  assert.match(main, /<div class="product__actions">\s*<a class="button button--quiet button--small" href="\/products\/1\/edit"[^]*<form method="post" action="\/products\/1\/delete">/);
  assert.ok(main.indexOf('<details') < main.indexOf('product__actions'), 'below the details');
  assert.equal((card.match(/product__actions/g) || []).length, 1);
  const css = require('node:fs').readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
  assert.match(css, /\.product__actions \{ display: flex; flex-wrap: wrap;/);
  assert.doesNotMatch(css, /\.product__actions \{[^}]*flex-direction: column/);
});

test('products view: Sort by select with Routine Order and A–Z, a plain GET form (works without JavaScript)', async () => {
  const html = await ejs.renderFile(view, { title: 'My Products', products: [product(1, 'A', 'Aqua')], sort: 'az', errors: {}, values: {}, saved: null, typeOptions: typeOptions(), paoChoices: [3, 6, 12], currentUser: { id: 1 }, csrfToken: () => 't' });
  assert.match(html, /<form method="get" action="\/products" class="products__sort" id="product-sort-form">/);
  assert.match(html, /<button type="submit"[^>]*id="product-sort-apply">Apply<\/button>/, 'Apply stays for people without JavaScript');
  assert.ok(html.indexOf('product-search-field') < html.indexOf('product-sort-form') && html.indexOf('class="products__tools"') < html.indexOf('product-search-field'), 'search and sort share one row');
  assert.match(html, /<option value="routine">Routine Order<\/option>/);
  assert.match(html, /<option value="az" selected>A–Z<\/option>/);
});

test('products view: the add form has optional Opened On and Use Within fields; a product shows its date line, and a passed date says so in words', async () => {
  const { describePao } = require('./pao');
  const today = new Date(Date.UTC(2026, 11, 2));
  const withDate = { ...product(1, 'Night Serum', 'Aqua, Retinol'), pao: describePao({ openedOn: '2026-10-12', paoMonths: 12 }, today) };
  const past = { ...product(2, 'Old Toner', 'Aqua'), pao: describePao({ openedOn: '2025-03-01', paoMonths: 6 }, today) };
  const none = { ...product(3, 'Plain Cream', 'Aqua'), pao: null };
  const html = await render([withDate, past, none]);
  assert.match(html, /<label for="add-opened">Opened On <span class="field__optional">\(Optional\)<\/span><\/label>\s*<input id="add-opened" name="openedOn" type="date"/);
  assert.match(html, /<select id="add-pao" name="pao">\s*<option value="" selected>Not Set<\/option>\s*<option value="3">3 months<\/option>/);
  assert.match(html, /<p class="pao">Opened 12 Oct 2026 · use within 12 months · ends 12 Oct 2027<\/p>/);
  assert.match(html, /<p class="pao">Opened 1 Mar 2025 · use within 6 months · end date was 1 Sep 2025<\/p>\s*<p class="pao__alert"><svg[^>]*aria-hidden="true"[^]*?<\/svg><span>The date on the pack has passed\. Check the pack\.<\/span><\/p>/, 'its own line, icon and words');
  assert.equal((html.match(/<p class="pao">/g) || []).length, 2, 'a product without a date has no line');
  assert.equal((html.match(/<p class="pao__alert">/g) || []).length, 1);
});

test('products view: "Ends soon" is a warning line with an icon and the date', async () => {
  const { describePao } = require('./pao');
  const soon = { ...product(1, 'Night Serum', 'Aqua, Retinol'), pao: describePao({ openedOn: '2026-06-20', paoMonths: 6 }, new Date(Date.UTC(2026, 11, 2))) };
  const html = await render([soon]);
  assert.match(html, /<p class="pao__alert"><svg[^]*?<\/svg><span>Ends soon · 20 Dec 2026<\/span><\/p>/);
});
