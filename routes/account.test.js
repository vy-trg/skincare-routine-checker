// Account routes with a fake store and a fake user: no database, no app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');
const bcrypt = require('bcryptjs');
const { createAccountRouter } = require('./account');

async function withServer(user, accounts, run, { logouts } = {}) {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.use(express.urlencoded({ extended: false }));
  app.use((req, res, next) => {
    req.user = user;
    req.sessionID = 'sid-current';
    req.isAuthenticated = () => Boolean(user);
    req.logout = (cb) => { (logouts || []).push(req.user && req.user.id); cb(); };
    res.locals.currentUser = user;
    res.locals.csrfToken = () => 'tok';
    next();
  });
  app.use('/account', createAccountRouter({ accounts }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try { await run(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((resolve) => server.close(resolve)); }
}

const me = { id: 7, email: 'ana@example.com', display_name: 'Ana', skin_type: 'dry', skin_type_other: null };
const HASH = bcrypt.hashSync('old-password-1', 4);
function fakeAccounts() {
  const calls = [];
  return {
    calls,
    summary: async (id) => { calls.push(['summary', id]); return { products: 3, am: 2, pm: 1 }; },
    updateProfile: async (id, profile) => { calls.push(['updateProfile', id, profile]); return true; },
    getPasswordHash: async (id) => { calls.push(['getPasswordHash', id]); return HASH; },
    setPassword: async (id, hash, keep) => { calls.push(['setPassword', id, hash, keep]); },
    deleteAccount: async (id) => { calls.push(['deleteAccount', id]); return true; },
  };
}
const post = (fields) => ({ method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });

test('account page: email, the summary line, the details form filled in, never the hash', async () => {
  const accounts = fakeAccounts();
  await withServer(me, accounts, async (base) => {
    const html = await (await fetch(`${base}/account`)).text();
    assert.match(html, /3 products saved · Morning routine: 2 steps · Evening routine: 1 step/);
    assert.match(html, /value="Ana"/);
    assert.match(html, /<option value="dry" selected>Dry<\/option>/);
    assert.match(html, /<a href="\/account\/delete">Delete Account<\/a>/);
    assert.doesNotMatch(html, /password_hash|\$2[aby]\$/);
    assert.deepEqual(accounts.calls, [['summary', 7]]);
  });
});

test('account page: a notice only for the two known ?saved= values', async () => {
  await withServer(me, fakeAccounts(), async (base) => {
    assert.match(await (await fetch(`${base}/account?saved=profile`)).text(), /Your details were saved\./);
    assert.match(await (await fetch(`${base}/account?saved=password`)).text(), /Your password was changed\./);
    assert.doesNotMatch(await (await fetch(`${base}/account?saved=<b>x</b>`)).text(), /role="status"/);
  });
});

test('profile: saves for req.user.id (never an id from the body), then redirects', async () => {
  const accounts = fakeAccounts();
  await withServer(me, accounts, async (base) => {
    const res = await fetch(`${base}/account/profile`, post({ display_name: '  Ana B ', skin_type: 'other', skin_type_other: ' very dry ', id: '1', user_id: '1' }));
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/account?saved=profile');
    assert.deepEqual(accounts.calls, [['updateProfile', 7, { displayName: 'Ana B', skinType: 'other', skinTypeOther: 'very dry' }]]);
  });
});

test('profile: errors show the form again with what was typed, status 400, nothing saved', async () => {
  const accounts = fakeAccounts();
  await withServer(me, accounts, async (base) => {
    const res = await fetch(`${base}/account/profile`, post({ display_name: 'x'.repeat(61), skin_type: 'nope' }));
    assert.equal(res.status, 400);
    const html = await res.text();
    assert.match(html, /Keep your display name under 60 characters\./);
    assert.match(html, /Choose one of the listed skin types\./);
    assert.ok(!accounts.calls.some((c) => c[0] === 'updateProfile'));
  });
});

test('password: the right current password changes it with a new bcrypt hash and keeps only this session', async () => {
  const accounts = fakeAccounts();
  await withServer(me, accounts, async (base) => {
    const res = await fetch(`${base}/account/password`, post({ current_password: 'old-password-1', new_password: 'new-password-2', confirm_password: 'new-password-2' }));
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/account?saved=password');
    const set = accounts.calls.find((c) => c[0] === 'setPassword');
    assert.equal(set[1], 7);
    assert.equal(set[3], 'sid-current');
    assert.notEqual(set[2], 'new-password-2');
    assert.ok(await bcrypt.compare('new-password-2', set[2]));
  });
});

test('password: a wrong current password is 401 (that is what the limiter counts), and nothing changes', async () => {
  const accounts = fakeAccounts();
  await withServer(me, accounts, async (base) => {
    const res = await fetch(`${base}/account/password`, post({ current_password: 'not-it-at-all', new_password: 'new-password-2', confirm_password: 'new-password-2' }));
    assert.equal(res.status, 401);
    const html = await res.text();
    assert.match(html, /That is not your current password\./);
    assert.doesNotMatch(html, /new-password-2|not-it-at-all/, 'no password is sent back');
    assert.ok(!accounts.calls.some((c) => c[0] === 'setPassword'));
  });
});

test('password: weak, mismatched, missing or unchanged passwords are 400 and never change the hash', async () => {
  const accounts = fakeAccounts();
  await withServer(me, accounts, async (base) => {
    const cases = [
      [{ current_password: 'old-password-1', new_password: 'short', confirm_password: 'short' }, /at least 8 characters/],
      [{ current_password: 'old-password-1', new_password: 'new-password-2', confirm_password: 'new-password-3' }, /two new passwords are not the same/],
      [{ current_password: '', new_password: 'new-password-2', confirm_password: 'new-password-2' }, /Enter your current password/],
      [{ current_password: 'old-password-1', new_password: 'old-password-1', confirm_password: 'old-password-1' }, /different from your current one/],
    ];
    for (const [fields, message] of cases) {
      const res = await fetch(`${base}/account/password`, post(fields));
      assert.equal(res.status, 400);
      assert.match(await res.text(), message);
    }
    assert.ok(!accounts.calls.some((c) => c[0] === 'setPassword'));
  });
});

test('password: a wrong current password AND a short new one: both errors show, status 401, nothing echoed', async () => {
  const accounts = fakeAccounts();
  await withServer(me, accounts, async (base) => {
    const res = await fetch(`${base}/account/password`, post({ current_password: 'not-it-at-all', new_password: 'short', confirm_password: 'short' }));
    assert.equal(res.status, 401, 'a wrong current password is what the limiter counts');
    const html = await res.text();
    assert.match(html, /That is not your current password\./);
    assert.match(html, /at least 8 characters/);
    assert.doesNotMatch(html, /not-it-at-all|value="short"/);
    assert.ok(!accounts.calls.some((c) => c[0] === 'setPassword'));
  });
});

test('password: wrong current + mismatch + too long: every error sits next to its field', async () => {
  await withServer(me, fakeAccounts(), async (base) => {
    const res = await fetch(`${base}/account/password`, post({ current_password: 'nope-nope-1', new_password: 'x'.repeat(73), confirm_password: 'y' }));
    assert.equal(res.status, 401);
    const html = await res.text();
    for (const field of ['current_password', 'new_password', 'confirm_password']) {
      assert.match(html, new RegExp('id="' + field + '"[^>]*>\\s*<button[^]*?</button>\\s*</div>(?:\\s*<p class="field__hint">[^<]*</p>)?\\s*<p class="field__error">'), field + ' has its error right after the input');
    }
  });
});

test('password: "same as the old one" is only said when the current password is right', async () => {
  await withServer(me, fakeAccounts(), async (base) => {
    const wrong = await (await fetch(`${base}/account/password`, post({ current_password: 'typed-wrong-1', new_password: 'typed-wrong-1', confirm_password: 'typed-wrong-1' }))).text();
    assert.match(wrong, /That is not your current password\./);
    assert.doesNotMatch(wrong, /different from your current one/);
  });
});

test('password: after 10 wrong current passwords the 11th is 429 with the wait time; successes and typos are not counted', async () => {
  await withServer({ ...me, id: 91 }, fakeAccounts(), async (base) => {
    for (let i = 0; i < 3; i += 1) assert.equal((await fetch(`${base}/account/password`, post({ current_password: 'old-password-1', new_password: 'new-password-2', confirm_password: 'new-password-2' }))).status, 302);
    for (let i = 0; i < 3; i += 1) assert.equal((await fetch(`${base}/account/password`, post({ current_password: 'old-password-1', new_password: 'x', confirm_password: 'x' }))).status, 400);
    for (let i = 0; i < 10; i += 1) assert.equal((await fetch(`${base}/account/password`, post({ current_password: 'wrong-password', new_password: 'new-password-2', confirm_password: 'new-password-2' }))).status, 401);
    const blocked = await fetch(`${base}/account/password`, post({ current_password: 'wrong-password', new_password: 'new-password-2', confirm_password: 'new-password-2' }));
    assert.equal(blocked.status, 429);
    assert.match(await blocked.text(), /Too many attempts\. Please wait about \d+ minutes? and try again\./);
  });
  // another user has their own budget
  await withServer({ ...me, id: 92 }, fakeAccounts(), async (base) => {
    assert.equal((await fetch(`${base}/account/password`, post({ current_password: 'wrong-password', new_password: 'new-password-2', confirm_password: 'new-password-2' }))).status, 401);
  });
});

test('delete page: says what goes and shows the email to type; the form has the CSRF token', async () => {
  await withServer(me, fakeAccounts(), async (base) => {
    const html = await (await fetch(`${base}/account/delete`)).text();
    assert.match(html, /<h1>Delete Account<\/h1>/);
    assert.match(html, /3 products saved · Morning routine: 2 steps · Evening routine: 1 step/);
    assert.match(html, /ana@example\.com/);
    assert.match(html, /name="_csrf" value="tok"/);
    assert.match(html, /there is no export/);
  });
});

test('delete: a wrong or missing email is 400, keeps what was typed, deletes nothing', async () => {
  const accounts = fakeAccounts();
  await withServer(me, accounts, async (base) => {
    for (const typed of ['someone@else.com', '', 'ana@example']) {
      const res = await fetch(`${base}/account/delete`, post({ confirm_email: typed }));
      assert.equal(res.status, 400, typed);
      assert.match(await res.text(), /That is not the email of this account\./);
    }
    assert.match(await (await fetch(`${base}/account/delete`, post({ confirm_email: 'wrong@x.co' }))).text(), /value="wrong@x\.co"/);
    assert.ok(!accounts.calls.some((c) => c[0] === 'deleteAccount'));
  });
});

test('delete: the typed email (any case, with spaces) deletes req.user.id\'s account and logs out', async () => {
  const accounts = fakeAccounts();
  const logouts = [];
  await withServer(me, accounts, async (base) => {
    const res = await fetch(`${base}/account/delete`, post({ confirm_email: '  ANA@Example.com ', user_id: '1' }));
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Account Deleted/);
    assert.deepEqual(accounts.calls.filter((c) => c[0] === 'deleteAccount'), [['deleteAccount', 7]]);
    assert.deepEqual(logouts, [7]);
  }, { logouts });
});

test('a guest is sent to log in from every account route', async () => {
  await withServer(null, fakeAccounts(), async (base) => {
    for (const [method, p] of [['GET', '/account'], ['GET', '/account/delete'], ['POST', '/account/profile'], ['POST', '/account/password'], ['POST', '/account/delete']]) {
      const res = await fetch(`${base}${p}`, { method, redirect: 'manual', ...(method === 'POST' ? post({}) : {}) });
      assert.equal(res.status, 302, `${method} ${p}`);
      assert.equal(res.headers.get('location'), '/login');
    }
  });
});
