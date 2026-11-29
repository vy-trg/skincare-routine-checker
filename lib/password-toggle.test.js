// The Show/Hide password buttons: markup on the three pages, and the click behaviour. No database.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ejs = require('ejs');
const toggle = require('../public/password-toggle');
const { SKIN_TYPES } = require('./skin-types');

const view = (name) => path.join(__dirname, '..', 'views', `${name}.ejs`);
const base = { title: 'T', currentUser: { id: 1, email: 'a@b.co' }, csrfToken: () => 'tok', errors: {}, values: {}, skinTypes: SKIN_TYPES };
const pages = {
  login: () => ejs.renderFile(view('login'), { ...base, currentUser: null }),
  register: () => ejs.renderFile(view('register'), { ...base, currentUser: null }),
  account: () => ejs.renderFile(view('account'), { ...base, summaryText: '0 products', notice: '', values: {} }),
};
const AUTOCOMPLETE = { login: ['current-password'], register: ['new-password'], account: ['current-password', 'new-password', 'new-password'] };

for (const [name, render] of Object.entries(pages)) {
  test(`${name}: every password field has a Show button that is hidden without JavaScript, pressed=false, controlling that field`, async () => {
    const html = await render();
    const inputs = [...html.matchAll(/<input id="([a-z_]+)"[^>]*type="password"[^>]*>/g)];
    assert.equal(inputs.length, AUTOCOMPLETE[name].length);
    for (const [tag, id] of inputs) {
      assert.match(html, new RegExp(`<button type="button" class="pw__toggle" hidden aria-pressed="false" aria-controls="${id}">[^]*?<span class="pw__label">Show</span>`));
      assert.match(tag, /autocomplete="/, 'autocomplete is kept');
    }
    assert.deepEqual(inputs.map(([tag]) => /autocomplete="([^"]+)"/.exec(tag)[1]), AUTOCOMPLETE[name]);
    assert.match(html, /<script src="\/password-toggle\.js"><\/script>/);
  });
}

test('the button has a 44px target, a focus style and the eye icon is decoration', () => {
  const css = require('node:fs').readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
  assert.match(css, /\.pw__toggle \{[^}]*min-width: 44px; min-height: 44px/);
  assert.match(css, /\.pw__toggle\[hidden\] \{ display: none; \}/);
  assert.match(css, /\.pw__toggle:focus-visible/);
});

test('next: password becomes text with the label Hide and pressed true, and back again; anything else is treated as text', () => {
  assert.deepEqual(toggle.next('password'), { type: 'text', label: 'Hide', pressed: true });
  assert.deepEqual(toggle.next('text'), { type: 'password', label: 'Show', pressed: false });
  assert.deepEqual(toggle.next('email'), { type: 'password', label: 'Show', pressed: false });
});

test('start: shows each button that has a field, and a click flips type, label and aria-pressed; a button without a field stays hidden', () => {
  const listeners = {};
  const label = { textContent: 'Show' };
  const attrs = {};
  const classes = new Set();
  const button = {
    hidden: true,
    getAttribute: () => 'password',
    setAttribute: (k, v) => { attrs[k] = v; },
    querySelector: () => label,
    classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
    addEventListener: (type, fn) => { listeners[type] = fn; },
  };
  const orphan = { hidden: true, getAttribute: () => 'missing', addEventListener() {}, setAttribute() {}, querySelector() {}, classList: { toggle() {} } };
  const input = { type: 'password' };
  const doc = { querySelectorAll: () => [button, orphan], getElementById: (id) => (id === 'password' ? input : null) };
  toggle.start(doc);
  assert.equal(button.hidden, false);
  assert.equal(orphan.hidden, true);
  listeners.click();
  assert.deepEqual([input.type, label.textContent, attrs['aria-pressed'], classes.has('is-on')], ['text', 'Hide', 'true', true]);
  listeners.click();
  assert.deepEqual([input.type, label.textContent, attrs['aria-pressed'], classes.has('is-on')], ['password', 'Show', 'false', false]);
});
