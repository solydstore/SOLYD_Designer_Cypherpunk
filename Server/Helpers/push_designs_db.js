// Helpers/push_designs_db.js
// Inserts a new row into the "designs" table after a successful Irys upload.

import pg from 'pg';

const { Pool } = pg;

// Heroku Postgres: DATABASE_URL is provided automatically
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
});

/**
 * Insert a design row.
 * Leaves payment-related fields null; sets payment_status to 'UNPAID'.
 *
 * @param {Object} params
 * @param {string} params.prodId
 * @param {string} params.previewUrl
 * @param {string} params.printUrl
 * @returns {Promise<{ id: number }>} inserted row id
 */
export async function insertDesign({ prodId, previewUrl, printUrl }) {
  const q = `
    INSERT INTO designs (
      prod_id,
      preview_url,
      print_url,
      -- upload_time defaults to now() in DB
      payment_status,
      shopify_order_num,
      payment_id,
      payment_date,
      customer_email
      -- created_at / updated_at default in DB
    )
    VALUES ($1, $2, $3, 'UNPAID', NULL, NULL, NULL, NULL)
    RETURNING id
  `;
  const { rows } = await pool.query(q, [prodId, previewUrl, printUrl]);
  return rows[0];
}
