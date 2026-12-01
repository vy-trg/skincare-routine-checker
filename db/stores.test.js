// Tests the query helpers with a FAKE pool: nothing here connects to a database.
// They check what is sent to the pool (the user id is always a parameter, the SQL is scoped by
// user_id, ids are never pasted into the SQL text) and how an empty result is turned into a
// not-found answer. They cannot prove the SQL itself is right: that is the manual test on Neon dev.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createProductStore } = require('./products');
const { createRoutineStore } = require('./routines');

// A fake pool that records every query and answers from a script (one answer per call).
function fakePool(answers = []) {
  const calls = [];
  return {
    calls,
    async query(text, values) {
      calls.push({ text, values });
      return answers.shift() || { rows: [], rowCount: 0 };
    },
  };
}

const compact = (text) => text.replace(/\s+/g, ' ');

// ---------------------------------------------------------------- products

test('products.list: filters by the user id it was given', async () => {
  const pool = fakePool([{ rows: [{ id: 1 }], rowCount: 1 }]);
  const rows = await createProductStore(pool).list(7);
  assert.deepEqual(rows, [{ id: 1 }]);
  assert.equal(pool.calls.length, 1);
  assert.match(compact(pool.calls[0].text), /WHERE user_id = \$1/);
  assert.deepEqual(pool.calls[0].values, [7]);
});

test('products.add: stores the product under the given user id, as parameters', async () => {
  const pool = fakePool([{ rows: [{ id: 3, name: 'Serum' }], rowCount: 1 }]);
  const row = await createProductStore(pool).add(7, { name: 'Serum', ingredients: 'Aqua, Retinol', type: 'serum' });
  assert.deepEqual(row, { id: 3, name: 'Serum' });
  assert.deepEqual(pool.calls[0].values, [7, 'Serum', 'Aqua, Retinol', 'serum', null, null]);
  assert.ok(!pool.calls[0].text.includes('Aqua'), 'user text must not be pasted into the SQL');
});

test('products.remove: deletes only WHERE id AND user_id, and says true when a row went', async () => {
  const pool = fakePool([{ rows: [], rowCount: 1 }]);
  assert.equal(await createProductStore(pool).remove(7, 42), true);
  assert.match(compact(pool.calls[0].text), /WHERE id = \$1 AND user_id = \$2/);
  assert.deepEqual(pool.calls[0].values, [42, 7]);
});

test("products.remove: another user's or a missing id deletes nothing and returns false", async () => {
  const pool = fakePool([{ rows: [], rowCount: 0 }]);
  assert.equal(await createProductStore(pool).remove(7, 99), false);
});

test('products: a database error is passed on, not swallowed', async () => {
  const pool = { query: async () => { throw new Error('boom'); } };
  await assert.rejects(createProductStore(pool).list(1), /boom/);
  await assert.rejects(createProductStore(pool).remove(1, 2), /boom/);
});

// ---------------------------------------------------------------- routines

test('routines.getProducts: scoped by user and period, and only joins products of the same user', async () => {
  const pool = fakePool([{ rows: [{ id: 1, name: 'A' }], rowCount: 1 }]);
  const rows = await createRoutineStore(pool).getProducts(7, 'am');
  assert.deepEqual(rows, [{ id: 1, name: 'A' }]);
  const text = compact(pool.calls[0].text);
  assert.match(text, /r\.user_id = \$1 AND r\.period = \$2/);
  assert.match(text, /p\.user_id = r\.user_id/);
  assert.deepEqual(pool.calls[0].values, [7, 'am']);
});

test("routines.addItem: another user's product is 'not-found' and nothing is written", async () => {
  const pool = fakePool([{ rows: [], rowCount: 0 }]); // the ownership check finds nothing
  assert.equal(await createRoutineStore(pool).addItem(7, 'am', 99), 'not-found');
  assert.equal(pool.calls.length, 1, 'no routine row and no routine item may be created');
  assert.match(compact(pool.calls[0].text), /WHERE id = \$1 AND user_id = \$2/);
  assert.deepEqual(pool.calls[0].values, [99, 7]);
});

test("routines.addItem: an owned product is added to the user's own routine", async () => {
  const pool = fakePool([
    { rows: [{ id: 5 }], rowCount: 1 }, // ownership check
    { rows: [{ id: 11 }], rowCount: 1 }, // routine upsert
    { rows: [], rowCount: 1 }, // insert item
  ]);
  assert.equal(await createRoutineStore(pool).addItem(7, 'pm', 5), 'added');
  assert.equal(pool.calls.length, 3);
  assert.deepEqual(pool.calls[1].values, [7, 'pm']); // routine found by (user, period), never by a request id
  assert.deepEqual(pool.calls[2].values, [11, 5, 127]); // the routine id comes from the upsert; every day by default
});

test("routines.addItem: a product that is already in the routine gives 'already'", async () => {
  const pool = fakePool([
    { rows: [{ id: 5 }], rowCount: 1 },
    { rows: [{ id: 11 }], rowCount: 1 },
    { rows: [], rowCount: 0 }, // ON CONFLICT DO NOTHING
  ]);
  assert.equal(await createRoutineStore(pool).addItem(7, 'am', 5), 'already');
});

test('routines.removeItem: scoped by user and period, true only when a row went', async () => {
  const gone = fakePool([{ rows: [{ position: 3 }], rowCount: 1 }]);
  assert.deepEqual(await createRoutineStore(gone).removeItem(7, 'am', 5), { position: 3, days: null });
  assert.match(compact(gone.calls[0].text), /RETURNING ri\.position, ri\.days/);
  assert.match(compact(gone.calls[0].text), /r\.user_id = \$1/);
  assert.deepEqual(gone.calls[0].values, [7, 'am', 5]);

  const none = fakePool([{ rows: [], rowCount: 0 }]);
  assert.equal(await createRoutineStore(none).removeItem(7, 'am', 5), null);
});

test('routines: every query is scoped by user_id and no id is pasted into the SQL', async () => {
  const pool = fakePool([
    { rows: [], rowCount: 0 }, // getProducts
    { rows: [{ id: 5 }], rowCount: 1 }, // addItem: ownership check
    { rows: [{ id: 11 }], rowCount: 1 }, // addItem: routine upsert
    { rows: [], rowCount: 1 }, // addItem: insert item
    { rows: [{ position: 1 }], rowCount: 1 }, // removeItem
  ]);
  const store = createRoutineStore(pool);
  await store.getProducts(123456, 'am');
  await store.addItem(123456, 'am', 987654);
  await store.removeItem(123456, 'am', 987654);
  assert.equal(pool.calls.length, 5);

  // The item insert (index 3) is the one query addressed by routine id. That id comes from the
  // upsert on (user_id, period), so it is the user's own routine; every other query names user_id.
  pool.calls.forEach((call, index) => {
    if (index !== 3) assert.match(call.text, /user_id/, `query ${index}`);
    assert.ok(!/123456|987654/.test(call.text), `query ${index}: values must be parameters`);
  });
});

// ---- Undo: putting a removed product back where it was ----

const addAt = async (position, owned = true) => {
  const pool = fakePool([
    { rows: owned ? [{ id: 5 }] : [], rowCount: owned ? 1 : 0 },
    { rows: [{ id: 11 }], rowCount: 1 },
    { rows: [], rowCount: 1 },
  ]);
  const result = await createRoutineStore(pool).addItem(7, 'pm', 5, position);
  return { pool, result };
};

test('routines.addItem with a position: one statement shifts the later items and inserts at that place', async () => {
  const { pool, result } = await addAt(2);
  assert.equal(result, 'added');
  const call = pool.calls[2];
  assert.deepEqual(call.values, [11, 5, 2, 127]); // the user's own routine id, the product, the position, the days: all parameters
  const text = compact(call.text);
  assert.match(text, /^WITH shifted AS \( UPDATE routine_items SET position = position \+ 1 WHERE routine_id = \$1::int AND position >= \$3::int/);
  assert.match(text, /NOT EXISTS \(SELECT 1 FROM routine_items WHERE routine_id = \$1::int AND product_id = \$2::int\)/);
  assert.match(text, /VALUES \(\$1::int, \$2::int, \$3::int, \$4::int\) ON CONFLICT \(routine_id, product_id\) DO NOTHING/);
});

test('routines.addItem: a missing or invalid position means the end of the routine', async () => {
  for (const bad of [undefined, null, 0, -1, 1.5, '2', NaN, 2147483648, {}]) {
    const { pool } = await addAt(bad);
    assert.deepEqual(pool.calls[2].values, [11, 5, 127], String(bad));
    assert.match(compact(pool.calls[2].text), /COALESCE\(MAX\(position\), 0\) \+ 1/);
  }
});

test("routines.addItem with a position: another user's product is still 'not-found' and nothing is written", async () => {
  const { pool, result } = await addAt(2, false);
  assert.equal(result, 'not-found');
  assert.equal(pool.calls.length, 1);
});

test('products.add: no type is stored as NULL, never as an empty string', async () => {
  const pool = fakePool([{ rows: [{ id: 3, name: 'X' }], rowCount: 1 }]);
  await createProductStore(pool).add(7, { name: 'X', ingredients: 'Aqua', type: '' });
  assert.deepEqual(pool.calls[0].values, [7, 'X', 'Aqua', null, null, null]);
});

test('products.get: filters by id AND user id, null when there is no such row for this user', async () => {
  const pool = fakePool([{ rows: [{ id: 5, name: 'A', ingredients_raw: 'Aqua', product_type: null }], rowCount: 1 }, { rows: [], rowCount: 0 }]);
  const store = createProductStore(pool);
  assert.equal((await store.get(7, 5)).id, 5);
  assert.deepEqual(pool.calls[0].values, [5, 7]);
  assert.match(pool.calls[0].text, /WHERE id = \$1 AND user_id = \$2/);
  assert.equal(await store.get(7, 99), null);
});

test('products.update: UPDATE ... WHERE id AND user_id with every value as a parameter; null when it is not theirs', async () => {
  const pool = fakePool([{ rows: [{ id: 5, name: 'New' }], rowCount: 1 }, { rows: [], rowCount: 0 }]);
  const store = createProductStore(pool);
  assert.deepEqual(await store.update(7, 5, { name: 'New', ingredients: 'Aqua, Retinol', type: 'serum' }), { id: 5, name: 'New' });
  assert.deepEqual(pool.calls[0].values, [5, 7, 'New', 'Aqua, Retinol', 'serum', null, null]);
  assert.match(pool.calls[0].text, /WHERE id = \$1 AND user_id = \$2/);
  assert.ok(!pool.calls[0].text.includes('Retinol'), 'user text must not be pasted into the SQL');
  assert.equal(await store.update(7, 99, { name: 'x', ingredients: 'Aqua', type: '' }), null);
  assert.equal(pool.calls[1].values[4], null, 'no type is NULL');
});

test('routines.getProducts: also returns the product type, still joined on the same user', async () => {
  const pool = fakePool([{ rows: [], rowCount: 0 }]);
  await createRoutineStore(pool).getProducts(7, 'am');
  assert.match(pool.calls[0].text, /p\.product_type/);
  assert.match(pool.calls[0].text, /p\.user_id = r\.user_id/);
});

// ---------------------------------------------------------------- accounts
const { createAccountStore } = require('./accounts');

function fakeTxPool(answers = []) {
  const calls = [];
  let released = 0;
  const client = {
    async query(text, values) { calls.push({ text: text.replace(/\s+/g, ' ').trim(), values }); if (/^(BEGIN|COMMIT|ROLLBACK)/.test(text)) return {}; return answers.shift() || { rows: [], rowCount: 0 }; },
    release() { released += 1; },
  };
  return { calls, get released() { return released; }, async connect() { return client; }, async query(text, values) { calls.push({ text: text.replace(/\s+/g, ' ').trim(), values }); return answers.shift() || { rows: [], rowCount: 0 }; } };
}

test('accounts.summary: one query for this user id only', async () => {
  const pool = fakeTxPool([{ rows: [{ products: 3, am: 2, pm: 1 }], rowCount: 1 }]);
  assert.deepEqual(await createAccountStore(pool).summary(7), { products: 3, am: 2, pm: 1 });
  assert.deepEqual(pool.calls[0].values, [7]);
  assert.match(pool.calls[0].text, /user_id = \$1/);
});

test('accounts.updateProfile / getPasswordHash: WHERE id = $1, values as parameters', async () => {
  const pool = fakeTxPool([{ rows: [], rowCount: 1 }, { rows: [{ password_hash: 'h' }], rowCount: 1 }, { rows: [], rowCount: 0 }]);
  const store = createAccountStore(pool);
  assert.equal(await store.updateProfile(7, { displayName: 'Ana', skinType: 'other', skinTypeOther: 'x' }), true);
  assert.deepEqual(pool.calls[0].values, [7, 'Ana', 'other', 'x']);
  assert.match(pool.calls[0].text, /WHERE id = \$1/);
  assert.equal(await store.getPasswordHash(7), 'h');
  assert.equal(await store.getPasswordHash(99), null);
});

test('accounts.setPassword: in one transaction, new hash for the user, and the user\'s OTHER session rows removed', async () => {
  const pool = fakeTxPool();
  await createAccountStore(pool).setPassword(7, '$2b$hash', 'sid-keep');
  const sql = pool.calls.map((c) => c.text);
  assert.match(sql[0], /^BEGIN/);
  assert.match(sql[1], /UPDATE users SET password_hash = \$2 WHERE id = \$1/);
  assert.deepEqual(pool.calls[1].values, [7, '$2b$hash']);
  assert.match(sql[2], /DELETE FROM "session" WHERE sess->'passport'->>'user' = \$1 AND sid <> \$2/);
  assert.deepEqual(pool.calls[2].values, ['7', 'sid-keep']);
  assert.match(sql[3], /^COMMIT/);
  assert.equal(pool.released, 1);
});

test('accounts.deleteAccount: session rows first, then the user, in one transaction; true when a user went', async () => {
  const pool = fakeTxPool([{ rows: [], rowCount: 2 }, { rows: [], rowCount: 1 }]);
  assert.equal(await createAccountStore(pool).deleteAccount(7), true);
  const sql = pool.calls.map((c) => c.text);
  assert.match(sql[0], /^BEGIN/);
  assert.match(sql[1], /DELETE FROM "session" WHERE sess->'passport'->>'user' = \$1/);
  assert.deepEqual(pool.calls[1].values, ['7']);
  assert.match(sql[2], /DELETE FROM users WHERE id = \$1/);
  assert.deepEqual(pool.calls[2].values, [7]);
  assert.match(sql[3], /^COMMIT/);
  assert.equal(pool.released, 1);
});

test('accounts: a failing statement rolls back, releases the connection and passes the error on', async () => {
  const pool = fakeTxPool();
  const client = await pool.connect();
  const original = client.query;
  client.query = async (text, values) => { if (/DELETE FROM users/.test(text)) throw new Error('boom'); return original(text, values); };
  await assert.rejects(createAccountStore(pool).deleteAccount(7), /boom/);
  assert.ok(pool.calls.some((c) => /^ROLLBACK/.test(c.text)));
  assert.ok(!pool.calls.some((c) => /^COMMIT/.test(c.text)));
  assert.equal(pool.released, 1);
});

test('routines.removeItem also returns the days the product had (for Undo)', async () => {
  const pool = fakePool([{ rows: [{ position: 3, days: 21 }], rowCount: 1 }]);
  assert.deepEqual(await createRoutineStore(pool).removeItem(7, 'am', 5), { position: 3, days: 21 });
});

test('routines.addItem puts back the days it is given (Undo); an invalid value means every day', async () => {
  const run = async (days, position) => {
    const pool = fakePool([{ rows: [{ id: 5 }], rowCount: 1 }, { rows: [{ id: 11 }], rowCount: 1 }, { rows: [], rowCount: 1 }]);
    await createRoutineStore(pool).addItem(7, 'pm', 5, position, days);
    return pool.calls[2].values;
  };
  assert.deepEqual(await run(21, undefined), [11, 5, 21]);
  assert.deepEqual(await run(21, 2), [11, 5, 2, 21]);
  for (const bad of [0, 128, -1, 1.5, '21', null, undefined, NaN]) assert.equal((await run(bad, undefined))[2], 127, String(bad));
});

test('routines.setDays: scoped by user and period, true only when a row changed; a bad mask never reaches the pool', async () => {
  const pool = fakePool([{ rows: [], rowCount: 1 }]);
  assert.equal(await createRoutineStore(pool).setDays(7, 'am', 5, 21), true);
  const text = compact(pool.calls[0].text);
  assert.match(text, /^UPDATE routine_items ri SET days = \$4 FROM routines r WHERE ri\.routine_id = r\.id AND r\.user_id = \$1 AND r\.period = \$2 AND ri\.product_id = \$3$/);
  assert.deepEqual(pool.calls[0].values, [7, 'am', 5, 21]);

  const none = fakePool([{ rows: [], rowCount: 0 }]);
  assert.equal(await createRoutineStore(none).setDays(7, 'am', 99, 21), false, "missing or someone else's product");
  const unused = fakePool();
  for (const bad of [0, 128, '5', null, undefined, 1.5]) assert.equal(await createRoutineStore(unused).setDays(7, 'am', 5, bad), false);
  assert.equal(unused.calls.length, 0);
});

test('routines.getProducts also reads the days of each row', async () => {
  const pool = fakePool([{ rows: [{ id: 1, days: 127 }], rowCount: 1 }]);
  await createRoutineStore(pool).getProducts(7, 'am');
  assert.match(compact(pool.calls[0].text), /ri\.position, ri\.days FROM/);
});

test('routines.moveItem: one statement, scoped by user and period, ownership through the products join', async () => {
  const pool = fakePool([{ rows: [{ position: 2, days: 21, inserted: 1 }], rowCount: 1 }]);
  assert.deepEqual(await createRoutineStore(pool).moveItem(7, 'am', 'pm', 5), { position: 2, days: 21, kept: false });
  assert.equal(pool.calls.length, 1, 'one statement: never in neither routine');
  const text = compact(pool.calls[0].text);
  assert.match(text, /DELETE FROM routine_items ri USING routines r, products p WHERE ri\.routine_id = r\.id AND r\.user_id = \$1 AND r\.period = \$2 AND ri\.product_id = \$3 AND p\.id = ri\.product_id AND p\.user_id = r\.user_id/);
  assert.match(text, /ON CONFLICT \(routine_id, product_id\) DO NOTHING/);
  assert.deepEqual(pool.calls[0].values, [7, 'am', 5, 'pm']);
});

test('routines.moveItem: already in the other routine means kept (the other days stay); not in this routine is null', async () => {
  const kept = fakePool([{ rows: [{ position: 1, days: 127, inserted: 0 }], rowCount: 1 }]);
  assert.deepEqual(await createRoutineStore(kept).moveItem(7, 'pm', 'am', 5), { position: 1, days: 127, kept: true });
  assert.match(compact(kept.calls[0].text), /ON CONFLICT \(routine_id, product_id\) DO NOTHING/, 'never overwrites the other routine\'s days');
  assert.equal(await createRoutineStore(fakePool([{ rows: [], rowCount: 0 }])).moveItem(7, 'am', 'pm', 99), null);
});

test('routines.undoMove: ONE transaction: BEGIN, put back at the old place with the old days, remove from where it is now, COMMIT', async () => {
  const pool = fakeTxPool([
    { rows: [{ id: 5 }], rowCount: 1 }, // ownership
    { rows: [{ id: 11 }], rowCount: 1 }, // routine
    { rows: [], rowCount: 1 }, // shift + insert
    { rows: [{ position: 4, days: 127 }], rowCount: 1 }, // delete from where it is now
  ]);
  assert.equal(await createRoutineStore(pool).undoMove(7, 'pm', 'am', 5, 2, 21, false), 'added');
  const texts = pool.calls.map((c) => c.text.split(' ')[0]);
  assert.equal(texts[0], 'BEGIN');
  assert.equal(texts[texts.length - 1], 'COMMIT');
  assert.equal(pool.calls.filter((c) => /^DELETE FROM routine_items/.test(c.text)).length, 1);
  assert.deepEqual(pool.calls.find((c) => /^DELETE/.test(c.text)).values, [7, 'pm', 5], 'removed from the routine where it is now, for this user');
  assert.deepEqual(pool.calls.find((c) => /^WITH shifted/.test(c.text)).values, [11, 5, 2, 21]);
  assert.equal(pool.released, 1);
});

test('routines.undoMove: kept means it stays in the routine it is in now: nothing is deleted', async () => {
  const pool = fakeTxPool([{ rows: [{ id: 5 }], rowCount: 1 }, { rows: [{ id: 11 }], rowCount: 1 }, { rows: [], rowCount: 1 }]);
  assert.equal(await createRoutineStore(pool).undoMove(7, 'pm', 'am', 5, undefined, undefined, true), 'added');
  assert.equal(pool.calls.some((c) => /^DELETE/.test(c.text)), false);
  assert.equal(pool.calls[pool.calls.length - 1].text, 'COMMIT');
});

test("routines.undoMove: someone else's product (or a missing one) rolls back and deletes nothing", async () => {
  const pool = fakeTxPool([{ rows: [], rowCount: 0 }]);
  assert.equal(await createRoutineStore(pool).undoMove(7, 'pm', 'am', 99, 2, 21, false), 'not-found');
  assert.equal(pool.calls.some((c) => /^DELETE/.test(c.text)), false);
  assert.equal(pool.calls[pool.calls.length - 1].text, 'ROLLBACK');
  assert.equal(pool.released, 1);
});

test('routines.undoMove: an error in the middle rolls back, releases the connection and is passed on', async () => {
  const calls = [];
  let released = 0;
  const client = {
    async query(text) {
      calls.push(text.replace(/\s+/g, ' ').trim().split(' ')[0]);
      if (/^SELECT id FROM products/.test(text.trim())) return { rows: [{ id: 5 }], rowCount: 1 };
      if (/^INSERT INTO routines/.test(text.trim())) throw new Error('boom');
      return { rows: [], rowCount: 0 };
    },
    release() { released += 1; },
  };
  await assert.rejects(createRoutineStore({ async connect() { return client; } }).undoMove(7, 'pm', 'am', 5, 2, 21, false), /boom/);
  assert.deepEqual([calls[0], calls[calls.length - 1]], ['BEGIN', 'ROLLBACK']);
  assert.equal(released, 1);
});

test('products.add / update: the opening date and PAO months go in as parameters (NULL when empty); list and get read the date as text', async () => {
  const pool = fakePool([{ rows: [{ id: 3, name: 'X' }], rowCount: 1 }, { rows: [{ id: 5, name: 'X' }], rowCount: 1 }, { rows: [], rowCount: 0 }, { rows: [], rowCount: 0 }]);
  const store = createProductStore(pool);
  await store.add(7, { name: 'X', ingredients: 'Aqua', type: '', openedOn: '2026-10-12', pao: '6' });
  assert.deepEqual(pool.calls[0].values, [7, 'X', 'Aqua', null, '2026-10-12', 6]);
  await store.update(7, 5, { name: 'X', ingredients: 'Aqua', type: '', openedOn: '', pao: '' });
  assert.deepEqual(pool.calls[1].values, [5, 7, 'X', 'Aqua', null, null, null]);
  assert.match(pool.calls[1].text, /WHERE id = \$1 AND user_id = \$2/);
  await store.list(7); await store.get(7, 5);
  for (const call of pool.calls.slice(2)) assert.match(call.text, /to_char\(opened_on, 'YYYY-MM-DD'\) AS opened_on, pao_months/, 'a DATE is read as text, so no time zone shifts it');
});
