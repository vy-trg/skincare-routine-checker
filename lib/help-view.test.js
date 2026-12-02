// Renders the real views/help.ejs: no database, no server, no browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ejs = require('ejs');
const { LABELS, NO_TIME_NOTE } = require('./timing');

const render = (currentUser = null) =>
  ejs.renderFile(path.join(__dirname, '..', 'views', 'help.ejs'), { title: 'Help', currentUser, csrfToken: () => 'tok' });
const text = (html) => html.replace(/<script[^]*?<\/script>|<[^>]+>/g, ' ').replace(/&#34;|&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ');

test('help: the thirteen questions are there, each in its own <details> with an answer', async () => {
  const html = await render();
  const names = [...html.matchAll(/<span class="active__name">([^<]+)<\/span>/g)].map((m) => m[1].replace(/&#34;/g, '"').replace(/&#39;/g, "'"));
  assert.deepEqual(names, [
    'What does Tap & Pat do?',
    'What do the blue and orange badges mean?',
    'Why do some actives say "No Set Time"?',
    'Does "No conflicts found" mean a routine is safe for me?',
    "Why didn't it find any actives in my product?",
    'How do I add a product to a routine?',
    'How do I set the days a product is used?',
    'Why are my routine steps in this order?',
    'What does "Move to Evening" do?',
    'How do you choose your sources?',
    "Why isn't an ingredient I know recognised?",
    'What are Other Ingredients?',
    'What happens when I delete my account?',
  ].map((q) => q.replace(/&/g, '&amp;')));
  assert.equal((html.match(/<details class="active__details">/g) || []).length, 13);
  assert.equal((html.match(/<div class="active__body">/g) || []).length, 13);
});

test('help: it is public, marks Help as the current page, and keeps the disclaimer', async () => {
  const html = await render(null);
  assert.match(html, /<a href="\/help" aria-current="page">Help<\/a>/);
  assert.match(html, /not medical advice/i);
});

test('help: the answers match the product (colours only group, "No Set Time", no safety claims)', async () => {
  const words = text(await render());
  assert.match(words, /do not mean safe or unsafe|does not mean safe or unsafe|A colour does not mean safe or unsafe/);
  assert.ok(LABELS.either === 'No Set Time' && words.includes('"No Set Time"'));
  assert.match(words, /None of our sources give a time of day/);
  assert.match(NO_TIME_NOTE, /None of our sources give a time of day/);
  assert.match(words, /No\. We only know a limited set of actives/);
  assert.match(words, /does not mean a product has none/);
  assert.match(words, /Lists separated only by spaces may not work, especially short ones; add commas between ingredients\./);
  assert.match(words, /Save to My Products/);
  assert.match(words, /Add to Morning and Add to Evening/);
  for (const claim of [/\bcures?\b/i, /\btreats?\b/i, /\bheals?\b/i, /\bdiagnos/i, /\bprevents?\b/i, /\bguarantee/i, /\bsafe for you\b/i, /\bmust\b/i, /\bevening only\b/i]) {
    assert.doesNotMatch(words, claim, `help text should not say ${claim}`);
  }
});

test('help: the new answers match the app (days, order with the AAD link, Move, sources, unrecognised ingredients, deleting an account)', async () => {
  const html = await render();
  const words = text(html);
  assert.match(words, /Change Days under a product's step[^]*Save Days/);
  assert.match(words, /the plan you set, not a record of what you used/);
  const order = require('./product-types').PRODUCT_TYPES.map((t) => require('./product-types').typeLabel(t).toLowerCase());
  assert.match(words, new RegExp('cleanser, toner, essence, serum, treatment, eye cream, moisturiser, oil, sunscreen, mask, patch, other'));
  assert.equal(order.join(', '), 'cleanser, toner, essence, serum, treatment, eye cream, moisturiser, oil, sunscreen, mask, patch, other', 'the answer lists the real type order');
  assert.match(html, /<a href="https:\/\/www\.aad\.org\/public\/everyday-care\/skin-care-basics\/care\/apply-skin-care-certain-order"[^>]*rel="noopener noreferrer">Source: American Academy of Dermatology<\/a>/);
  assert.match(words, /Only part of this order has a source/);
  assert.match(words, /Remove from Morning and only removes it there/);
  assert.match(words, /DermNet and the American Academy of Dermatology[^]*independent academic reviews/);
  assert.match(words, /We do not use pages written or paid for by an ingredient maker or a brand/);
  assert.match(words, /We only add an ingredient when an independent source names it/);
  assert.match(words, /removes your account, your saved products, your Morning and Evening routines and your logins on every device/);
  assert.match(words, /cannot be undone and there is no export/);
});

test('help: the AAD order link is the one the Routines page uses', () => {
  assert.equal(require('./routine-page').ORDER_SOURCE_URL, 'https://www.aad.org/public/everyday-care/skin-care-basics/care/apply-skin-care-certain-order');
});
