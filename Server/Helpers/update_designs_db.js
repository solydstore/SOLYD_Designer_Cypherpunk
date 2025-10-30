// Helpers/update_designs_db.js
// Marks the latest design for a given product_id as PAID when Shopify
// sends an "orders/paid" webhook.
//
// 🖥️  When this code runs (e.g. after a payment), you'll see terminal logs like:
//    ✅ [Shopify] Updated design 42 (prod_id=1234567890) to PAID
//    ⚠️ [Shopify] Paid latest design for prod_id=1234567890, but webhook design_url was older.
// These help confirm which design got marked as PAID in the database.

import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
});

/**
 * Update ONE design row to PAID using prod_id.
 * Always chooses the most recent upload (upload_time DESC, id DESC)
 * and ignores older designs for the same prod_id.
 */
async function markDesignPaid({
  prodId,
  previewUrl,
  shopifyOrderName,
  shopifyOrderId,
  paidAtISO,
  customerEmail,
}) {
  const client = await pool.connect();
  try {
    const sql = `
      WITH latest AS (
        SELECT id, preview_url
        FROM designs
        WHERE prod_id = $1
        ORDER BY upload_time DESC, id DESC
        LIMIT 1
      )
      UPDATE designs d
      SET payment_status    = 'PAID',
          shopify_order_num = $2,
          payment_id        = $3,
          payment_date      = $4::timestamptz,
          customer_email    = COALESCE($5, d.customer_email),
          updated_at        = now()
      FROM latest l
      WHERE d.id = l.id
      RETURNING d.id, l.preview_url;
    `;
    const params = [
      prodId,
      shopifyOrderName || null,
      String(shopifyOrderId || ''),
      paidAtISO || new Date().toISOString(),
      customerEmail || null,
    ];
    const { rows } = await client.query(sql, params);

    if (rows?.length) {
      const matchedId = rows[0].id;
      const latestPreview = rows[0].preview_url;
      console.log(`✅ [Shopify] Updated design ${matchedId} (prod_id=${prodId}) to PAID`);

      // If webhook points to an older design_url, warn about it
      if (previewUrl && latestPreview && previewUrl !== latestPreview) {
        console.warn(
          `⚠️ [Shopify] Paid latest design for prod_id=${prodId}, but webhook design_url was older.\n` +
          `Latest: ${latestPreview}\nWebhook: ${previewUrl}`
        );
      }

      return matchedId;
    }
    console.warn(`⚠️ [Shopify] No matching design found for prod_id=${prodId}`);
    return null;
  } catch (err) {
    console.error(`💥 [Shopify] DB update failed for prod_id=${prodId}:`, err.message);
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Extract line item custom properties from a Shopify order payload:
 *  - properties[product_id]  (your custom 10-digit id)
 *  - properties[design_url]  (Irys preview URL)
 */
function* extractCustomLineItems(order) {
  const items = Array.isArray(order?.line_items) ? order.line_items : [];
  for (const li of items) {
    const props = Array.isArray(li?.properties) ? li.properties : [];
    const map = Object.create(null);
    for (const p of props) {
      if (!p?.name) continue;
      map[p.name] = p.value;
    }
    const prodId = map['product_id'] || map['custom_pid'] || null;
    const designUrl = map['design_url'] || null;

    if (prodId) {
      yield {
        prodId: String(prodId),
        previewUrl: designUrl || null,
      };
    }
  }
}

/**
 * Main entry: process the entire order and update all matched designs.
 * Returns a list of updated design IDs.
 */
export async function updateDesignsFromShopifyOrder(order) {
  const shopifyOrderName = order?.name ?? null;           // e.g. "#1001"
  const shopifyOrderId   = order?.id ?? null;             // numeric id
  const paidAtISO        = order?.processed_at || order?.updated_at || new Date().toISOString();
  const customerEmail    = order?.email || null;

  const updated = [];
  for (const { prodId, previewUrl } of extractCustomLineItems(order)) {
    const id = await markDesignPaid({
      prodId,
      previewUrl,
      shopifyOrderName,
      shopifyOrderId,
      paidAtISO,
      customerEmail,
    });
    if (id) updated.push(id);
  }
  return updated;
}
