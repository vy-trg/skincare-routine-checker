// Renders the REAL views/routine.ejs with sample data (no database, no server) and checks the HTML.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ejs = require('ejs');
const { buildRoutinePage, PRECAUTION_LINE } = require('./routine-page');

const view = path.join(__dirname, '..', 'views', 'routine.ejs');
const row = (id, name, ingredients_raw) => ({ id, name, ingredients_raw });
const everyProduct = [1, 2, 3, 4, 5].map((id) => ({ id, name: `Product ${id}` }));

async function render({ period = 'am', am = [], pm = [], products = everyProduct, today } = {}) {
  const page = buildRoutinePage({ period, rowsByPeriod: { am, pm }, allProducts: products, today });
  return ejs.renderFile(view, { title: 'Test', period, page, currentUser: { id: 1 }, csrfToken: () => 'tok-123' });
}

const clearAm = [row(1, 'Serum', 'Aqua, Niacinamide'), row(2, 'Cream', 'Aqua, Sodium Hyaluronate')];
const conflictPm = [row(3, 'Toner', 'Aqua, Glycolic Acid'), row(4, 'Night Serum', 'Aqua, Retinol, Tocopherol')];

test('routine view: an AM | PM toggle of two real links, with only the current one marked', async () => {
  for (const period of ['am', 'pm']) {
    const html = await render({ period });
    const nav = /<nav class="seg"[^]*?<\/nav>/.exec(html)[0];
    assert.match(nav, /href="\/routines\/am"/);
    assert.match(nav, /href="\/routines\/pm"/);
    assert.equal((nav.match(/aria-current="page"/g) || []).length, 1);
    assert.match(nav, new RegExp(`href="/routines/${period}" aria-current="page"`));
    assert.match(nav, new RegExp(`>${period === 'am' ? 'Morning' : 'Evening'}</a>`));
    assert.match(nav, />Morning</);
    assert.match(nav, />Evening</);
  }
});

test('routine view: both routines are in the page, and only the current one is marked as current', async () => {
  const html = await render({ period: 'pm', am: clearAm, pm: conflictPm });
  assert.match(html, /id="routine-am-title"[^>]*>(?:<img[^>]*>)?Morning Routine</);
  assert.match(html, /id="routine-pm-title"[^>]*>(?:<img[^>]*>)?Evening Routine</);
  assert.equal((html.match(/class="routine routine--current"/g) || []).length, 1);
  assert.match(html, /<section class="routine routine--current" aria-labelledby="routine-pm-title">/);
});

test('routine view: rows have a step number, the name in bold, an icon and one chip per active', async () => {
  const html = await render({ pm: conflictPm });
  const pm = html.slice(html.indexOf('routine-pm-title'));
  assert.match(pm, /<span class="step__number" aria-hidden="true">1<\/span>/);
  assert.match(pm, /<span class="step__number" aria-hidden="true">2<\/span>/);
  assert.match(pm, /<strong class="step__name">Night Serum<\/strong>/);
  assert.match(pm, /<span class="product-icon" aria-hidden="true"><img class="doodle" src="\/illustrations\/type-(toner|other)\.svg"/); // by type, never tinted by active family
  assert.doesNotMatch(pm, /<span class="product-icon" data-category/);
  assert.match(pm, /<span class="chip" data-category="retinoid">Retinol<\/span>/);
  assert.match(pm, /<span class="chip" data-category="antioxidant">Tocopherol \(vitamin E\)<\/span>/);
});

test('routine view: a product with no known active gets a grey icon, no chips and a plain note', async () => {
  const html = await render({ am: [row(1, 'Plain Cream', 'Aqua, Cetyl Alcohol')] });
  const am = html.slice(html.indexOf('routine-am-title'), html.indexOf('routine-pm-title'));
  assert.match(am, /<span class="product-icon" aria-hidden="true">/);
  assert.doesNotMatch(am, /class="chip"/);
  assert.match(am, /No known actives found/);
});

test('routine view: there are no percentages anywhere', async () => {
  const html = await render({ am: clearAm, pm: conflictPm });
  const body = html.replace(/<style[^]*?<\/style>/g, '').replace(/<svg class="crayon-defs"[^]*?<\/svg>/, ''); // the drawing filter uses % for its size
  assert.doesNotMatch(body, /\d\s*%/);
});

test('routine view: a conflict is a white insight card with badge, title, chips, reason and source; the precaution is shown once below', async () => {
  const html = await render({ pm: conflictPm });
  const card = /<article class="insight insight--caution"[^>]*>[^]*?<\/article>/.exec(html)[0];
  assert.match(card, /<p class="insight__badge">[^]*<svg[^]*Use With Care\s*<\/p>/, 'a triangle icon and the level in words');
  assert.match(card, /<h4 class="insight__title">Use at Different Times<span class="status-live">: Glycolic acid with Retinol<\/span><\/h4>/);
  assert.match(card, /<a class="chip chip--link" href="#step-pm-3">Glycolic acid · Toner<\/a>[^]*<a class="chip chip--link" href="#step-pm-4">Retinol · Night Serum<\/a>/, 'each active with its product, linking to that step');
  assert.match(html, /<li class="step" id="step-pm-3"/);
  assert.match(card, /<p class="insight__reason">Exfoliating while using a retinoid may worsen dryness/);
  assert.match(card, />Source: [A-Za-z][^<]+<\/a>/, 'the name of the source, not just the word Source');
  assert.match(card, /<a href="https:\/\/[^"]+" target="_blank" rel="noopener noreferrer"/);
  assert.ok(!card.includes(PRECAUTION_LINE), 'the precaution is not repeated inside the card');
  assert.equal(html.split(PRECAUTION_LINE).length - 1, 1, 'the precaution appears once');
  assert.ok(html.indexOf(PRECAUTION_LINE) > html.indexOf('</article>'), 'below the cards');
  assert.doesNotMatch(html.slice(html.indexOf('routine-am-title'), html.indexOf('routine-pm-title')), /class="insight/);
});

test('routine view: the calm card shows the claim, the three facts and the reminder', async () => {
  const html = await render({ am: clearAm });
  const card = /<div class="calm">[^]*?<\/div>/.exec(html)[0];
  assert.ok(card.includes('No conflicts found between your products.'));
  assert.equal((card.match(/<span class="calm__tick"/g) || []).length, 3);
  assert.match(card, /No warning does not mean this routine suits you\./);
});

test('routine view: an empty routine has no Conflicts section; one product with actives says to add another; no claim for a single known active', async () => {
  const empty = await render({});
  const one = await render({ am: [row(1, 'Serum', 'Aqua, Niacinamide')] });
  const two = await render({ am: [row(1, 'Serum', 'Aqua, Niacinamide'), row(2, 'Other', 'Aqua, Niacinamide')] });
  for (const html of [empty, one, two]) {
    assert.doesNotMatch(html, /No conflicts found/);
    assert.doesNotMatch(html, /class="calm"/);
  }
  assert.doesNotMatch(empty.slice(empty.indexOf('routine-am-title'), empty.indexOf('routine-pm-title')), /Conflicts/);
  assert.match(one, /Add another product to compare\./);
  assert.match(two, /Only one known active was found in this routine/);
});

test('routine view: every POST form has the CSRF field, and ids are not repeated', async () => {
  const html = await render({ am: clearAm, pm: conflictPm });
  const forms = html.match(/<form method="post"/g) || [];
  const fields = html.match(/<input type="hidden" name="_csrf" value="tok-123">/g) || [];
  assert.ok(forms.length >= 6, `forms: ${forms.length}`); // 4 removes + 2 add forms (Log Out is on the account page now)
  assert.equal(fields.length, forms.length);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, `duplicate ids: ${ids.join(', ')}`);
  assert.match(html, /<label for="product_id_am">\+ Add a Product<\/label>/);
  assert.match(html, /<label for="product_id_pm">\+ Add a Product<\/label>/);
});

test('routine view: forms post to the routine they sit in', async () => {
  const html = await render({ am: clearAm, pm: conflictPm });
  const am = html.slice(html.indexOf('routine-am-title'), html.indexOf('routine-pm-title'));
  const pm = html.slice(html.indexOf('routine-pm-title'));
  assert.match(am, /action="\/routines\/am\/items"/);
  assert.match(am, /action="\/routines\/am\/items\/1\/delete"/);
  assert.doesNotMatch(am, /\/routines\/pm\//);
  assert.match(pm, /action="\/routines\/pm\/items\/3\/delete"/);
});

test('routine view: product names are escaped', async () => {
  const html = await render({ am: [row(1, '<script>alert(1)</script>', 'Aqua, Niacinamide')] });
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('routine view: the disclaimer stays on the page', async () => {
  const html = await render({});
  assert.match(html, /For general information only\. This is not medical advice\./);
});

test('routine view: each step has a number, a crayon bottle, the bold name, and a quiet remove button with a clear label', async () => {
  const html = await render({ am: clearAm });
  const steps = html.match(/<li class="step"[^]*?<\/li>\s*(?=<li class="step"|<\/ol>)/g);
  assert.equal(steps.length, 2);
  assert.match(steps[0], /<span class="step__number" aria-hidden="true">1<\/span>/);
  assert.match(steps[0], /<img class="doodle" src="\/illustrations\/type-[a-z-]+\.svg" alt=""/);
  assert.match(steps[0], /<strong class="step__name">Serum<\/strong>/);
  assert.match(steps[0], /<button type="submit" aria-label="Remove Serum"><span aria-hidden="true">×<\/span><\/button>/);
  assert.doesNotMatch(steps[0], />Remove</, 'the visible control is just the x');
});

test('routine view: the add control is a dashed pill with its label, the choice and the button', async () => {
  const html = await render({});
  assert.match(html, /<form method="post" action="\/routines\/am\/items" class="add">[^]*<label for="product_id_am">\+ Add a Product<\/label>[^]*<select[^]*<button type="submit" class="button button--small">Add to Morning<\/button>/);
});

test('routine view: a sun and a moon, and no margin note on the page', async () => {
  const html = await render({});
  assert.match(html, /\/illustrations\/sun\.svg/);
  assert.match(html, /\/illustrations\/moon\.svg/);
  assert.equal((html.match(/class="margin-note"/g) || []).length, 0);
  assert.doesNotMatch(html, /one new thing at a time/);
});

test('routine view: the add button says which routine it adds to', async () => {
  const html = await render({});
  assert.match(html, />Add to Morning</);
  assert.match(html, />Add to Evening</);
});

test('routine view: a line under the heading links to the conflicts, only when there are some', async () => {
  const html = await render({ am: clearAm, pm: conflictPm });
  assert.match(html, /<p class="routine__watch"><a href="#conflicts-pm">1 combination to watch<\/a><\/p>/);
  assert.match(html, /<h3 class="routine__subhead" id="conflicts-pm">/);
  assert.equal((html.match(/routine__watch/g) || []).length, 1, 'none for the morning routine, which has no conflicts');
  const none = await render({ am: clearAm });
  assert.doesNotMatch(none, /routine__watch|to watch/);
});

test('routine view: the nav has one Routines link marked as the current page', async () => {
  const html = await render({});
  const nav = /<nav class="masthead__nav"[^]*?<\/nav>/.exec(html)[0];
  assert.match(nav, /<a href="\/routines\/am" aria-current="page">Routines<\/a>/);
  assert.doesNotMatch(nav, /aria-current="page">Products/);
  assert.doesNotMatch(nav, />Morning<|>Evening</);
  assert.equal((nav.match(/aria-current="page"/g) || []).length, 1);
});

test('routine view: the toast says what was removed, offers Undo with its own CSRF token, and is absent otherwise', async () => {
  const page = buildRoutinePage({ period: 'am', rowsByPeriod: { am: [], pm: [] }, allProducts: everyProduct });
  const html = await ejs.renderFile(view, { title: 'T', period: 'am', page, currentUser: { id: 1 }, csrfToken: () => 'tok-123', removed: { id: 3, name: '<b>Odd</b> Serum', position: 2 } });
  const toast = /<div class="toast"[^]*?<\/div>/.exec(html)[0];
  assert.match(toast, /role="status"/);
  assert.match(toast, /Removed &lt;b&gt;Odd&lt;\/b&gt; Serum/, 'the name is escaped');
  assert.match(toast, /<form method="post" action="\/routines\/am\/items"/);
  assert.match(toast, /name="_csrf" value="tok-123"/);
  assert.match(toast, /name="product_id" value="3"/);
  assert.match(toast, /name="position" value="2"/);
  assert.match(toast, />Undo</);
  assert.doesNotMatch(await render({}), /class="toast"/);
});

test('routine view: each step shows its suggested time with the reason and source, and a What\'s Inside? disclosure', async () => {
  const html = await render({ pm: conflictPm });
  const toner = html.slice(html.indexOf('routine-pm-title')).split('<li class="step"')[1];
  assert.match(toner, /<span class="timing__label">Suggested: Evening<\/span>/);
  assert.match(toner, /Has glycolic acid, an AHA \(a type of exfoliant\)\. DermNet says leave-on alpha hydroxy acid products should be applied at night/);
  assert.match(toner, /<summary>What's Inside\?<\/summary>/);
  assert.match(toner, /<p class="inside__summary">[^<]+<\/p>/);
  assert.match(toner, />Source: DermNet<\/a>/);
});

test('routine view: a product with no known actives says No Set Time and that we do not know enough', async () => {
  const html = await render({ am: [row(1, 'Plain Cream', 'Aqua, Cetyl Alcohol')] });
  assert.match(html, /<span class="timing__label timing__label--none">No Set Time<\/span>/);
  assert.match(html, /We don(?:'|&#39;)t know enough about this product to suggest a time\./);
  assert.match(html, /No known actives found in this product\./);
});

const withIngredients = (id, name, ingredients_raw) => ({ id, name, ingredients_raw });
const renderWith = (opts) => render(opts);

test('routine view: the toggle is always there and no CSS rule hides it or puts the routines side by side', () => {
  const css = require('node:fs').readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
  assert.doesNotMatch(css, /\.seg \{ display: none; \}/);
  assert.doesNotMatch(css, /\.routines \{ display: grid/);
  assert.match(css, /\.routine \{ display: none; \}/);
});

test('routine view: "Suggested for This Routine" has only sourced times; No Set Time products are in "Not Sure When? Check the Label"; each has an Add form', async () => {
  const products = [withIngredients(1, 'Glow Toner', 'Aqua, Glycolic Acid'), withIngredients(2, 'Bright Serum', 'Aqua, Niacinamide'), withIngredients(3, 'Plain', 'Aqua')];
  const html = await renderWith({ period: 'pm', products });
  const am = html.slice(html.indexOf('routine-am-title'), html.indexOf('routine-pm-title'));
  const pm = html.slice(html.indexOf('routine-pm-title'));
  const list = (part, heading) => new RegExp('<h3 class="routine__subhead">' + heading + '</h3>\\s*<ul class="suggested">([^]*?)</ul>').exec(part);
  // Evening: Glow Toner is suggested (DermNet); the other two are "not sure"
  const sugg = list(pm, 'Suggested for This Routine')[1];
  assert.match(sugg, /Glow Toner/);
  assert.doesNotMatch(sugg, /Bright Serum|Plain|No Set Time/);
  assert.match(sugg, /Has glycolic acid, an AHA \(a type of exfoliant\)\. DermNet says/);
  assert.match(sugg, />Source: DermNet<\/a>/);
  const unsure = list(pm, 'Not Sure When\\? Check the Label')[1];
  assert.match(unsure, /Bright Serum/);
  assert.match(unsure, /Plain/);
  assert.doesNotMatch(unsure, /Glow Toner/);
  assert.doesNotMatch(unsure, /No Set Time/, 'the label is left out; only the explanation stays');
  assert.match(unsure, /<p class="timing__reason">None of our sources give a time of day for these actives\.<\/p>/);
  assert.match(unsure, /<p class="timing__reason">We don(?:'|&#39;)t know enough about this product to suggest a time\.<\/p>/);
  for (const part of [sugg, unsure]) {
    const form = /<form method="post" action="\/routines\/pm\/items">[^]*?<\/form>/.exec(part)[0];
    assert.match(form, /name="_csrf" value="tok-123"/);
    assert.match(form, /name="product_id" value="\d"/);
    assert.match(form, />Add<\/button>/);
  }
  // Morning: an evening suggestion never shows; the sourced list is hidden, the other has the two No Set Time products
  assert.doesNotMatch(am, /Suggested for This Routine/);
  assert.doesNotMatch(am, /Glow Toner<\/strong>\s*<p class="timing"/);
  assert.match(list(am, 'Not Sure When\\? Check the Label')[1], /Bright Serum[^]*Plain/);
  assert.ok(pm.indexOf('Suggested for This Routine') < pm.indexOf('Not Sure When?') && pm.indexOf('Not Sure When?') < pm.indexOf('+ Add a Product'), 'both lists sit above the Add a Product pill');
});

test('routine view: products already in the routine are not suggested, and the block is hidden when nothing fits', async () => {
  const toner = withIngredients(1, 'Glow Toner', 'Aqua, Glycolic Acid');
  const inPm = await renderWith({ period: 'pm', products: [toner], pm: [toner] });
  assert.doesNotMatch(inPm.slice(inPm.indexOf('routine-pm-title')), /Suggested for This Routine/);
  const onlyEvening = await renderWith({ period: 'am', products: [toner] });
  assert.doesNotMatch(onlyEvening.slice(onlyEvening.indexOf('routine-am-title'), onlyEvening.indexOf('routine-pm-title')), /Not Sure When/);
  const am = onlyEvening.slice(onlyEvening.indexOf('routine-am-title'), onlyEvening.indexOf('routine-pm-title'));
  assert.doesNotMatch(am, /Suggested for This Routine/, 'only an evening product: nothing fits Morning');
  assert.match(am, /\+ Add a Product/, 'it can still be added by hand');
  assert.doesNotMatch(await renderWith({ products: [] }), /Suggested for This Routine/);
});

test('routine view: Suggested: ... keeps the orange underline, No Set Time is plain muted text', async () => {
  const html = await renderWith({ pm: [withIngredients(1, 'Toner', 'Aqua, Glycolic Acid'), withIngredients(2, 'Plain', 'Aqua')] });
  assert.match(html, /<span class="timing__label">Suggested: Evening<\/span>/);
  assert.match(html, /<span class="timing__label timing__label--none">No Set Time<\/span>/);
  const css = require('node:fs').readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
  assert.match(css, /\.timing__label--none \{[^}]*text-decoration: none;/);
});

test('routine view: with two or more steps a hint says the order is a common order by type; no medical claim', async () => {
  const two = await render({ am: [row(1, 'A', 'Aqua, Niacinamide'), row(2, 'B', 'Aqua')] });
  assert.match(two, /The AAD suggests cleansing first, then any treatment, then moisturiser and\/or sunscreen\. Other steps follow a common order\. <a href="https:\/\/www\.aad\.org\/public\/everyday-care\/skin-care-basics\/care\/apply-skin-care-certain-order"[^>]*>Source: American Academy of Dermatology<\/a>/);
  assert.doesNotMatch(await render({ am: [row(1, 'A', 'Aqua')] }), /The AAD suggests/);
});

test('routine view: a guessed type is shown as muted text with an Edit link; a saved type has no note', async () => {
  const html = await render({ am: [{ id: 1, name: 'Plain Moisturiser', ingredients_raw: 'Aqua', product_type: null }, { id: 2, name: 'Mystery', ingredients_raw: 'Aqua', product_type: null }, { id: 3, name: 'Wash', ingredients_raw: 'Aqua', product_type: 'cleanser' }] });
  assert.match(html, /<span class="list__meta">Moisturiser · Type guessed from the name\. <a href="\/products\/1\/edit">Edit<\/a><\/span>/);
  assert.match(html, /<span class="list__meta">Cleanser<\/span>/);
  assert.equal((html.match(/Type guessed from the name/g) || []).length, 1, 'no guess, no note');
});

test('routine view: a product in both routines gets the muted note on its step in both, and a product in one does not', async () => {
  const shared = withIngredients(1, 'Toner', 'Aqua, Glycolic Acid');
  const html = await renderWith({ am: [shared, withIngredients(2, 'Solo', 'Aqua')], pm: [shared] });
  const note = 'This product is in both routines. Check the label for how often to use it.';
  const am = html.slice(html.indexOf('routine-am-title'), html.indexOf('routine-pm-title'));
  const pm = html.slice(html.indexOf('routine-pm-title'));
  assert.equal(am.split(note).length - 1, 1);
  assert.equal(pm.split(note).length - 1, 1);
  assert.match(am.split('<li class="step"')[1], new RegExp(note));
  assert.doesNotMatch(am.split('<li class="step"')[2], new RegExp(note));
  assert.match(html, /<p class="timing__reason">This product is in both routines\./);
});

test('routine view: the both-routines note comes right under the name and type, before the chips and the time', async () => {
  const shared = withIngredients(1, 'Toner', 'Aqua, Glycolic Acid');
  const html = await renderWith({ am: [shared], pm: [shared] });
  const step = html.slice(html.indexOf('routine-am-title'), html.indexOf('routine-pm-title')).split('<li class="step"')[1];
  const at = (text) => step.indexOf(text);
  assert.ok(at('<strong class="step__name">') < at('This product is in both routines.'));
  assert.ok(at('This product is in both routines.') < at('<ul class="chips"'), 'above the chips');
  assert.ok(at('This product is in both routines.') < at('<summary>What\'s Inside?</summary>'));
});

test('routine view: each step shows its days and a Change Days form with seven checkboxes, CSRF, and no JavaScript needed', async () => {
  const html = await renderWith({ am: [{ ...withIngredients(1, 'Toner', 'Aqua'), days: 21 }, withIngredients(2, 'Cream', 'Aqua')] });
  const am = html.slice(html.indexOf('routine-am-title'), html.indexOf('routine-pm-title'));
  const [, first, second] = am.split('<li class="step"');
  assert.match(first, /Days: Mon, Wed, Fri<\/p>/);
  assert.match(second, /Days: Every day<\/p>/);
  const form = /<form method="post" action="\/routines\/am\/items\/1\/days"[^]*?<\/form>/.exec(first)[0];
  assert.match(form, /name="_csrf" value="tok-123"/);
  assert.match(form, /<legend>Days to use Toner in the Morning routine<\/legend>/);
  assert.equal((form.match(/type="checkbox" name="days"/g) || []).length, 7);
  assert.deepEqual([...form.matchAll(/value="(\w+)"( checked)?>/g)].filter((m) => m[2]).map((m) => m[1]), ['mon', 'wed', 'fri']);
  assert.match(form, />Save Days<\/button>/);
  assert.match(first, /<summary>Change Days<\/summary>/);
  assert.doesNotMatch(first, /<details class="inside days" open>/, 'closed unless the form was refused');
  assert.match(first, /<details class="inside days">/, 'the same disclosure as What\'s Inside?');
});

test('routine view: a conflict card says on which days the two are used together, only when it is not every day', async () => {
  const html = await renderWith({ pm: [{ ...withIngredients(1, 'Peel', 'Aqua, Glycolic Acid'), days: 3 }, { ...withIngredients(2, 'Night Serum', 'Aqua, Retinol'), days: 1 }] });
  assert.match(html, /<p class="insight__days">Used together on: Mon<\/p>/);
  const every = await renderWith({ pm: [withIngredients(1, 'Peel', 'Aqua, Glycolic Acid'), withIngredients(2, 'Night Serum', 'Aqua, Retinol')] });
  assert.doesNotMatch(every, /insight__days/);
});

test('routine view: a Move to Evening button with the note sits on a Morning step with a sourced evening time, with CSRF', async () => {
  const html = await renderWith({ am: [withIngredients(1, 'Glow Toner', 'Aqua, Glycolic Acid'), withIngredients(2, 'Serum', 'Aqua, Niacinamide')] });
  const am = html.slice(html.indexOf('routine-am-title'), html.indexOf('routine-pm-title'));
  const [, first, second] = am.split('<li class="step"');
  assert.match(first, /<p class="timing__reason">Suggested: Evening\. This product is in your Morning routine\.<\/p>/);
  const form = /<form method="post" action="\/routines\/am\/items\/1\/move">[^]*?<\/form>/.exec(first)[0];
  assert.match(form, /name="_csrf" value="tok-123"/);
  assert.match(form, /aria-label="Move to Evening: Glow Toner">Move to Evening<\/button>/);
  assert.doesNotMatch(second, /Move to/);
  const pm = html.slice(html.indexOf('routine-pm-title'));
  assert.doesNotMatch(pm, /Move to Morning/);
});

test('routine view: a merged conflict card shows one chip per product, each linking to its step', async () => {
  const html = await renderWith({ pm: [withIngredients(1, 'Acid Peel Pads', 'Aqua, Lactic Acid, Glycolic Acid'), withIngredients(2, 'Night Serum', 'Aqua, Retinol')] });
  assert.equal((html.match(/class="insight /g) || []).length, 1);
  assert.match(html, /<a class="chip chip--link" href="#step-pm-1">Glycolic acid, Lactic acid · Acid Peel Pads<\/a>/);
  assert.match(html, /<a class="chip chip--link" href="#step-pm-2">Retinol · Night Serum<\/a>/);
});

test('routine view: a product already in the other routine gets "Remove from Morning (already in Evening)" instead of Move, posting to the same route', async () => {
  const toner = withIngredients(1, 'Glow Toner', 'Aqua, Glycolic Acid');
  const html = await renderWith({ am: [toner], pm: [toner] });
  const am = html.slice(html.indexOf('routine-am-title'), html.indexOf('routine-pm-title'));
  const form = /<form method="post" action="\/routines\/am\/items\/1\/move">[^]*?<\/form>/.exec(am)[0];
  assert.match(form, /name="_csrf"/);
  assert.match(form, />Remove from Morning \(already in Evening\)<\/button>/);
  assert.doesNotMatch(am, /Move to Evening/);
  const pm = html.slice(html.indexOf('routine-pm-title'));
  assert.doesNotMatch(pm, /\/move"/, 'in Evening it is where the source suggests: no button');
});

test('routine view: a step shows only the PAO warning (icon and words); the full Opened/use within/ends line stays on Products', async () => {
  const today = new Date(Date.UTC(2026, 11, 2));
  const html = await render({ period: 'pm', today, pm: [{ id: 1, name: 'Night Serum', ingredients_raw: 'Aqua, Retinol', product_type: 'serum', opened_on: '2026-06-20', pao_months: 6, days: 127 }] });
  assert.match(html, /<p class="pao__alert"><svg[^]*?<\/svg><span>Ends soon · 20 Dec 2026<\/span>/);
  assert.doesNotMatch(html, /Opened 20 Jun 2026|use within 6 months/);
  const quiet = await render({ period: 'pm', today, pm: [{ id: 1, name: 'Far Cream', ingredients_raw: 'Aqua', product_type: 'moisturiser', opened_on: '2026-10-12', pao_months: 12, days: 127 }] });
  assert.doesNotMatch(quiet, /class="pao/, 'no warning, no line at all');
});
