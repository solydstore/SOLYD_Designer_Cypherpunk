import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import cors from 'cors';
import sharp from 'sharp';
import { Mutex } from 'async-mutex';

import { getIrys } from './Helpers/irysClient.js';
import { ensureFunds, ensurePrefundForMultiplier } from './Helpers/irysFunding.js';
import { uploadWithRetry } from './Helpers/irysUploadHelper.js';
import { insertDesign } from './Helpers/push_designs_db.js';

import { verifyShopifyWebhookHmac } from './Helpers/verify_shopify_hmac.js';
import { updateDesignsFromShopifyOrder } from './Helpers/update_designs_db.js'

const app = express();
app.use(cors({ origin: '*' }));

const IRYS_PREFUND_TARGET_MULTIPLIER = Number(process.env.IRYS_PREFUND_TARGET_MULTIPLIER || '50');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) =>
    file.mimetype === 'image/png' ? cb(null, true) : cb(new Error('Only PNG images are allowed')),
});

const fundMutex = new Mutex();
const FUND_BUFFER_PERCENT = Number(process.env.IRYS_FUND_BUFFER_PERCENT || '10');

app.post(
  '/api/upload',
  upload.fields([
    { name: 'customer_design', maxCount: 1 },
    { name: 'case_back_print_file', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const productId = (req.body.product_id || '').trim();
      if (!productId) return res.status(400).json({ error: 'product_id is required' });

      const cdFile = req.files?.customer_design?.[0];
      const backFile = req.files?.case_back_print_file?.[0];
      if (!cdFile || !backFile) return res.status(400).json({ error: 'Both PNGs are required' });

      const irys = await getIrys({
        WALLET_PRIVATE_KEY: process.env.WALLET_PRIVATE_KEY,
        RPC_ENDPOINT: process.env.RPC_ENDPOINT,
      });

      // Optimize losslessly & upload in parallel
      const [cdBuf, backBuf] = await Promise.all([
        sharp(cdFile.buffer).png({ compressionLevel: 9, palette: true }).toBuffer(),
        sharp(backFile.buffer).png({ compressionLevel: 9, palette: true }).toBuffer(),
      ]);

      const totalBytes = cdBuf.length + backBuf.length;

     // Fund only if needed; if we actually had to fund, THEN do the bigger top-up
      await fundMutex.runExclusive(async () => {
        // 1) Make sure we can cover THIS request (with buffer)
        const { didFund } = await ensureFunds(irys, totalBytes, FUND_BUFFER_PERCENT);

        // 2) Only if we funded (i.e., without funding this upload would fail),
        //    perform one bigger top-up to cover ~N more requests.
        if (didFund) {
          await ensurePrefundForMultiplier(
            irys,
            totalBytes,
            FUND_BUFFER_PERCENT,
            IRYS_PREFUND_TARGET_MULTIPLIER
          );
        }
      });



      const customerDesignTx = await uploadWithRetry(irys, cdBuf, {
          contentType: 'image/png', attempts: 3, timeoutMs: 45000,
        });
        const caseBackTx = await uploadWithRetry(irys, backBuf, {
          contentType: 'image/png', attempts: 3, timeoutMs: 45000,
        });

      // Log to DB (payment_* fields left null; status set to UNPAID)
      const { id: designId } = await insertDesign({
        prodId: productId,
        previewUrl: customerDesignTx.irysUrl,
        printUrl: caseBackTx.irysUrl,
      });

      return res.status(200).json({
        design_id: designId,
        product_id: productId,
        customer_design_url: customerDesignTx.irysUrl,
        case_back_url: caseBackTx.irysUrl,
        payment_status: 'UNPAID',
      });
    } catch (err) {
      console.error('💥 Upload error:', err?.stack || err?.message || err);
      return res.status(500).json({ error: err?.message || 'Upload failed' });
    }
  }
);

// IMPORTANT: do not use express.json() for this route.
// We need the raw body to verify HMAC.
app.post(
  '/webhooks/shopify/orders-paid',
  express.raw({ type: 'application/json' }),
  verifyShopifyWebhookHmac,
  async (req, res) => {
    try {
      const order = JSON.parse(req.body.toString('utf8'));

      // (Optional) sanity-check topic/shop headers
      const topic = String(req.headers['x-shopify-topic'] || '');
      if (topic !== 'orders/paid') {
        // Accept but ignore unexpected topics on this endpoint
        return res.status(200).send('Ignored: unexpected topic');
      }

      const updatedIds = await updateDesignsFromShopifyOrder(order);

      // Respond 200 quickly so Shopify stops retrying
      return res.status(200).json({ updated_design_ids: updatedIds });
    } catch (err) {
      console.error('Webhook error:', err?.stack || err?.message || err);
      // Return 400 so Shopify may retry
      return res.status(400).send('Bad webhook payload');
    }
  }
);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Server is listening on :${PORT}`);
});
