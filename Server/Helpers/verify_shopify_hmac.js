// Helpers/verify_shopify_hmac.js
// Express middleware to verify Shopify webhook HMAC (Base64) on raw body.

import crypto from 'crypto';

const REQUIRED_HEADERS = ['x-shopify-hmac-sha256', 'x-shopify-shop-domain', 'x-shopify-topic'];

export function verifyShopifyWebhookHmac(req, res, next) {
  try {
    const secret = process.env.SHOPIFY_WEBHOOK_SECRET;
    if (!secret) return res.status(500).send('SHOPIFY_WEBHOOK_SECRET not configured');

    for (const h of REQUIRED_HEADERS) {
      if (!req.headers[h]) return res.status(400).send(`Missing header: ${h}`);
    }

    // IMPORTANT: req.body must be a Buffer (raw), not parsed JSON.
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
    const received = String(req.headers['x-shopify-hmac-sha256'] || '');

    // Constant-time compare
    const ok =
      received.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));

    if (!ok) {
      return res.status(401).send('Invalid HMAC');
    }

    return next();
  } catch (err) {
    return res.status(400).send('Webhook verification failed');
  }
}
