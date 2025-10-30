// scripts/init-db.js
// Creates the "designs" table (idempotent) and an updated_at trigger.

import pg from 'pg';

const { Client } = pg;

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false }, // Heroku PG
  });

  const sql = `
  -- 1) Create the table (idempotent)
  CREATE TABLE IF NOT EXISTS designs (
    id                 bigserial PRIMARY KEY,
    prod_id            text NOT NULL,
    preview_url        text NOT NULL,
    print_url          text NOT NULL,
    upload_time        timestamptz NOT NULL DEFAULT now(),
    payment_status     text NOT NULL DEFAULT 'PENDING', -- keep simple (you can upgrade to enum later)
    shopify_order_num  text,
    payment_id         text,
    payment_date       timestamptz,
    customer_email     text,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now()
  );

  -- 2) Helpful indexes
  CREATE INDEX IF NOT EXISTS idx_designs_prod_id ON designs (prod_id);
  CREATE INDEX IF NOT EXISTS idx_designs_upload_time ON designs (upload_time);
  CREATE INDEX IF NOT EXISTS idx_designs_payment_status ON designs (payment_status);

  -- 3) updated_at trigger
  CREATE OR REPLACE FUNCTION set_updated_at()
  RETURNS trigger AS $$
  BEGIN
    NEW.updated_at = now(); 
    RETURN NEW;
  END;
  $$ LANGUAGE plpgsql;

  DROP TRIGGER IF EXISTS trg_designs_updated_at ON designs;
  CREATE TRIGGER trg_designs_updated_at
  BEFORE UPDATE ON designs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  `;

  try {
    await client.connect();
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    console.log('✅ Database initialization complete.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('💥 Database initialization failed:', err);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

main();
