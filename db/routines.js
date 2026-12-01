// Routine queries. A factory that receives the pool, so tests can pass a fake pool.
//
// A routine is never addressed by an id from a request. It is always "this user's AM (or PM)
// routine", found by (user_id, period). The schema does not stop a routine_items row from
// pointing at another user's product, so this file checks ownership itself.

const { isValidMask, EVERY_DAY } = require('../lib/schedule');

const INT4_MAX = 2147483647;

// The two writes below take `db` (the pool, or one client inside a transaction) so they can be reused by undoMove.
async function insertItem(db, userId, period, productId, position, days) {
  const owned = await db.query(
    `SELECT id FROM products WHERE id = $1 AND user_id = $2`,
    [productId, userId],
  );
  if (owned.rowCount === 0) return 'not-found';

  const routine = await db.query(
    `INSERT INTO routines (user_id, period)
     VALUES ($1, $2)
     ON CONFLICT (user_id, period) DO UPDATE SET period = EXCLUDED.period
     RETURNING id`,
    [userId, period],
  );
  const routineId = routine.rows[0].id;

  const daysMask = isValidMask(days) ? days : EVERY_DAY;
  const at = Number.isInteger(position) && position >= 1 && position <= INT4_MAX ? position : null;
  const inserted = at === null
    ? await db.query(
      `INSERT INTO routine_items (routine_id, product_id, position, days)
       SELECT $1::int, $2::int, COALESCE(MAX(position), 0) + 1, $3::int
         FROM routine_items
        WHERE routine_id = $1::int
       ON CONFLICT (routine_id, product_id) DO NOTHING`,
      [routineId, productId, daysMask],
    )
    // One statement, so the shift and the insert happen together. The shift is skipped when the product is
    // already in the routine (then nothing is inserted either). The routine id is still the user's own.
    : await db.query(
      `WITH shifted AS (
         UPDATE routine_items SET position = position + 1
          WHERE routine_id = $1::int AND position >= $3::int
            AND NOT EXISTS (SELECT 1 FROM routine_items WHERE routine_id = $1::int AND product_id = $2::int)
      )
       INSERT INTO routine_items (routine_id, product_id, position, days)
       VALUES ($1::int, $2::int, $3::int, $4::int)
       ON CONFLICT (routine_id, product_id) DO NOTHING`,
      [routineId, productId, at, daysMask],
    );
  return inserted.rowCount > 0 ? 'added' : 'already';
}

// null if the product was not in this user's routine; otherwise { position, days }, the place and the days it had.
async function deleteItem(db, userId, period, productId) {
  const result = await db.query(
    `DELETE FROM routine_items ri
      USING routines r
      WHERE ri.routine_id = r.id
        AND r.user_id = $1
        AND r.period = $2
        AND ri.product_id = $3
      RETURNING ri.position, ri.days`,
    [userId, period, productId],
  );
  if (result.rowCount === 0) return null;
  const position = result.rows && result.rows[0] ? result.rows[0].position : null;
  const days = result.rows && result.rows[0] ? result.rows[0].days : null;
  return { position: Number.isInteger(position) ? position : null, days: isValidMask(days) ? days : null };
}

function createRoutineStore(pool) {
  return {
    // The products in one routine, in routine order. The join on p.user_id = r.user_id means a
    // row that points at someone else's product is never returned, even if one existed.
    async getProducts(userId, period) {
      const { rows } = await pool.query(
        `SELECT p.id, p.name, p.ingredients_raw, p.product_type, to_char(p.opened_on, 'YYYY-MM-DD') AS opened_on, p.pao_months, ri.position, ri.days
           FROM routines r
           JOIN routine_items ri ON ri.routine_id = r.id
           JOIN products p ON p.id = ri.product_id AND p.user_id = r.user_id
          WHERE r.user_id = $1 AND r.period = $2
          ORDER BY ri.position, p.id`,
        [userId, period],
      );
      return rows;
    },

    // Adds one of the user's own products to the user's routine: at the end, or (undo of a remove) back at
    // `position` when that is a plain positive integer, pushing the items from that position down by one.
    // Returns 'added', 'already' (it was in the routine) or 'not-found' (no such product for this
    // user: missing id and another user's id look the same). The routine row is created on demand,
    // and only after the product is known to be the user's, so a rejected request leaves no trace.
    // `days` (Undo only) puts back the days the product had; anything that is not a valid mask means every day.
    async addItem(userId, period, productId, position, days) {
      return insertItem(pool, userId, period, productId, position, days);
    },

    // null if the product was not in this user's routine; otherwise { position, days }, the place and the days it
    // had, so an undo can put it back as it was (the product itself stays).
    async removeItem(userId, period, productId) {
      return deleteItem(pool, userId, period, productId);
    },

    // Moves a product from one of the user's routines to the other in ONE statement, so it is never in neither.
    // It goes to the end of the other routine with the days it had here. If it is already in the other routine
    // it is only removed here and the other routine's days stay as they are (`kept: true`).
    // null when the product is not in this user's `from` routine (missing id and someone else's id look the same).
    async moveItem(userId, from, to, productId) {
      const result = await pool.query(
        `WITH src AS (
           DELETE FROM routine_items ri
            USING routines r, products p
            WHERE ri.routine_id = r.id AND r.user_id = $1 AND r.period = $2 AND ri.product_id = $3
              AND p.id = ri.product_id AND p.user_id = r.user_id
           RETURNING ri.position, ri.days
         ), dst AS (
           INSERT INTO routines (user_id, period)
           SELECT $1::int, $4::text WHERE EXISTS (SELECT 1 FROM src)
           ON CONFLICT (user_id, period) DO UPDATE SET period = EXCLUDED.period
           RETURNING id
         ), ins AS (
           INSERT INTO routine_items (routine_id, product_id, position, days)
           SELECT dst.id, $3::int, COALESCE((SELECT MAX(position) FROM routine_items WHERE routine_id = dst.id), 0) + 1, src.days
             FROM dst, src
           ON CONFLICT (routine_id, product_id) DO NOTHING
           RETURNING 1
         )
         SELECT src.position, src.days, (SELECT COUNT(*) FROM ins)::int AS inserted FROM src`,
        [userId, from, productId, to],
      );
      if (result.rowCount === 0 || !result.rows[0]) return null;
      const { position, days, inserted } = result.rows[0];
      return { position: Number.isInteger(position) ? position : null, days: isValidMask(days) ? days : null, kept: inserted === 0 };
    },

    // Undo of a move, in ONE transaction so the product is never left in both routines: it goes back to `back` at its old
    // place with its old days (the ownership check is inside insertItem) and is removed from `from` (where it is now),
    // unless `kept` (it was already in `from` before the move, so it stays there). 'not-found' = not the user's product.
    async undoMove(userId, from, back, productId, position, days, kept) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const added = await insertItem(client, userId, back, productId, position, days);
        if (added === 'not-found') {
          await client.query('ROLLBACK');
          return 'not-found';
        }
        if (!kept) await deleteItem(client, userId, from, productId);
        await client.query('COMMIT');
        return added;
      } catch (err) {
        try { await client.query('ROLLBACK'); } catch (rollbackErr) { /* the first error is the one to report */ }
        throw err;
      } finally {
        client.release();
      }
    },

    // Saves the days of one product in the user's routine. false when it is not in this user's routine
    // (missing id and someone else's id look the same). `mask` must already be valid (see lib/schedule.js).
    async setDays(userId, period, productId, mask) {
      if (!isValidMask(mask)) return false;
      const result = await pool.query(
        `UPDATE routine_items ri
            SET days = $4
           FROM routines r
          WHERE ri.routine_id = r.id
            AND r.user_id = $1
            AND r.period = $2
            AND ri.product_id = $3`,
        [userId, period, productId, mask],
      );
      return result.rowCount > 0;
    },
  };
}

module.exports = { createRoutineStore };
