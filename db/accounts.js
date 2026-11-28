// Account queries. A factory that receives the pool, so tests can pass a fake pool.
//
// Every query is for the user id the caller passes in (req.user.id). Sessions are rows in the "session" table
// (connect-pg-simple): the user id is in the JSON under passport.user, and nothing links that table to users,
// so deleting an account or changing a password has to remove those rows itself.

function createAccountStore(pool) {
  // BEGIN / COMMIT on one connection; any error rolls back and is passed on.
  async function inTransaction(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch (rollbackErr) { /* the first error is the one to report */ }
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    // { products, am, pm }: how many products the user has and how many items are in each routine.
    async summary(userId) {
      const { rows } = await pool.query(
        `SELECT
           (SELECT count(*) FROM products WHERE user_id = $1)::int AS products,
           (SELECT count(*) FROM routine_items ri JOIN routines r ON r.id = ri.routine_id WHERE r.user_id = $1 AND r.period = 'am')::int AS am,
           (SELECT count(*) FROM routine_items ri JOIN routines r ON r.id = ri.routine_id WHERE r.user_id = $1 AND r.period = 'pm')::int AS pm`,
        [userId],
      );
      return rows[0];
    },

    // `profile` is already validated (lib/validation.js validateProfile).
    async updateProfile(userId, { displayName, skinType, skinTypeOther }) {
      const result = await pool.query(
        `UPDATE users SET display_name = $2, skin_type = $3, skin_type_other = $4 WHERE id = $1`,
        [userId, displayName, skinType, skinTypeOther],
      );
      return result.rowCount > 0;
    },

    // The hash is only ever read here, to compare with the current password; it never reaches a view.
    async getPasswordHash(userId) {
      const { rows } = await pool.query(`SELECT password_hash FROM users WHERE id = $1`, [userId]);
      return rows[0] ? rows[0].password_hash : null;
    },

    // Saves the new hash and ends every OTHER login of this user (their session rows), keeping the one in
    // `keepSessionId`. Both happen or neither.
    async setPassword(userId, passwordHash, keepSessionId) {
      await inTransaction(async (client) => {
        await client.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [userId, passwordHash]);
        await client.query(
          `DELETE FROM "session" WHERE sess->'passport'->>'user' = $1 AND sid <> $2`,
          [String(userId), String(keepSessionId)],
        );
      });
    },

    // Deletes the user. Products, routines and routine items go with it (ON DELETE CASCADE); the session rows
    // are deleted first, in the same transaction. true if a user was deleted.
    async deleteAccount(userId) {
      return inTransaction(async (client) => {
        await client.query(`DELETE FROM "session" WHERE sess->'passport'->>'user' = $1`, [String(userId)]);
        const result = await client.query(`DELETE FROM users WHERE id = $1`, [userId]);
        return result.rowCount > 0;
      });
    },
  };
}

module.exports = { createAccountStore };
