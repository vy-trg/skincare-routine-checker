// Routine queries. A factory that receives the pool, so tests can pass a fake pool.
//
// A routine is never addressed by an id from a request. It is always "this user's AM (or PM)
// routine", found by (user_id, period). The schema does not stop a routine_items row from
// pointing at another user's product, so this file checks ownership itself.

const INT4_MAX = 2147483647;

function createRoutineStore(pool) {
  return {
    // The products in one routine, in routine order. The join on p.user_id = r.user_id means a
    // row that points at someone else's product is never returned, even if one existed.
    async getProducts(userId, period) {
      const { rows } = await pool.query(
        `SELECT p.id, p.name, p.ingredients_raw, p.product_type, ri.position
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
    async addItem(userId, period, productId, position) {
      const owned = await pool.query(
        `SELECT id FROM products WHERE id = $1 AND user_id = $2`,
        [productId, userId],
      );
      if (owned.rowCount === 0) return 'not-found';

      const routine = await pool.query(
        `INSERT INTO routines (user_id, period)
         VALUES ($1, $2)
         ON CONFLICT (user_id, period) DO UPDATE SET period = EXCLUDED.period
         RETURNING id`,
        [userId, period],
      );
      const routineId = routine.rows[0].id;

      const at = Number.isInteger(position) && position >= 1 && position <= INT4_MAX ? position : null;
      const inserted = at === null
        ? await pool.query(
          `INSERT INTO routine_items (routine_id, product_id, position)
           SELECT $1::int, $2::int, COALESCE(MAX(position), 0) + 1
             FROM routine_items
            WHERE routine_id = $1::int
           ON CONFLICT (routine_id, product_id) DO NOTHING`,
          [routineId, productId],
        )
        // One statement, so the shift and the insert happen together. The shift is skipped when the product is
        // already in the routine (then nothing is inserted either). The routine id is still the user's own.
        : await pool.query(
          `WITH shifted AS (
             UPDATE routine_items SET position = position + 1
              WHERE routine_id = $1::int AND position >= $3::int
                AND NOT EXISTS (SELECT 1 FROM routine_items WHERE routine_id = $1::int AND product_id = $2::int)
          )
           INSERT INTO routine_items (routine_id, product_id, position)
           VALUES ($1::int, $2::int, $3::int)
           ON CONFLICT (routine_id, product_id) DO NOTHING`,
          [routineId, productId, at],
        );
      return inserted.rowCount > 0 ? 'added' : 'already';
    },

    // null if the product was not in this user's routine; otherwise { position }, the place it had, so an
    // undo can put it back there (the product itself stays).
    async removeItem(userId, period, productId) {
      const result = await pool.query(
        `DELETE FROM routine_items ri
          USING routines r
          WHERE ri.routine_id = r.id
            AND r.user_id = $1
            AND r.period = $2
            AND ri.product_id = $3
          RETURNING ri.position`,
        [userId, period, productId],
      );
      if (result.rowCount === 0) return null;
      const position = result.rows && result.rows[0] ? result.rows[0].position : null;
      return { position: Number.isInteger(position) ? position : null };
    },
  };
}

module.exports = { createRoutineStore };
