// Product queries. A factory that receives the pool (like configurePassport), so tests can pass a
// fake pool and this file never requires db/pool.js.
//
// Ownership rule: every query is filtered by the user id the caller passes in, which routes take
// from req.user.id and nowhere else. A product id from a request is only ever used together with it.

function createProductStore(pool) {
  return {
    // All products of one user, newest first.
    async list(userId) {
      const { rows } = await pool.query(
        `SELECT id, name, ingredients_raw, product_type, to_char(opened_on, 'YYYY-MM-DD') AS opened_on, pao_months, created_at
           FROM products
          WHERE user_id = $1
          ORDER BY created_at DESC, id DESC`,
        [userId],
      );
      return rows;
    },

    // `product` is already validated (lib/products.js validateProduct).
    async add(userId, { name, ingredients, type, openedOn, pao }) {
      const { rows } = await pool.query(
        `INSERT INTO products (user_id, name, ingredients_raw, product_type, opened_on, pao_months)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, name`,
        [userId, name, ingredients, type || null, openedOn || null, pao ? Number(pao) : null],
      );
      return rows[0];
    },

    // One product of THIS user, or null (missing id and another user's id look the same).
    async get(userId, productId) {
      const { rows } = await pool.query(
        `SELECT id, name, ingredients_raw, product_type, to_char(opened_on, 'YYYY-MM-DD') AS opened_on, pao_months
           FROM products
          WHERE id = $1 AND user_id = $2`,
        [productId, userId],
      );
      return rows[0] || null;
    },

    // Changes one product of THIS user; `product` is already validated. { id, name } or null when it is not theirs.
    // The routines keep the product: routine_items points at the product id, which does not change.
    async update(userId, productId, { name, ingredients, type, openedOn, pao }) {
      const { rows } = await pool.query(
        `UPDATE products
            SET name = $3, ingredients_raw = $4, product_type = $5, opened_on = $6, pao_months = $7
          WHERE id = $1 AND user_id = $2
          RETURNING id, name`,
        [productId, userId, name, ingredients, type || null, openedOn || null, pao ? Number(pao) : null],
      );
      return rows[0] || null;
    },

    // Sets only the type of one product of THIS user (the "Change type?" prompt). { id, name } or null when it is not theirs.
    async setType(userId, productId, type) {
      const { rows } = await pool.query(
        `UPDATE products SET product_type = $3 WHERE id = $1 AND user_id = $2 RETURNING id, name`,
        [productId, userId, type],
      );
      return rows[0] || null;
    },

    // true if a product of THIS user was deleted. false for a missing id and for another user's id
    // alike, so the route answers 404 in both cases. routine_items rows go away by ON DELETE CASCADE.
    async remove(userId, productId) {
      const result = await pool.query(
        `DELETE FROM products
          WHERE id = $1 AND user_id = $2`,
        [productId, userId],
      );
      return result.rowCount > 0;
    },
  };
}

module.exports = { createProductStore };
