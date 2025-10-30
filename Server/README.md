# ☁️ SOLYD Upload Server - Irys + Shopify Integration

A secure **Node.js + Express** backend that powers the **upload → storage → checkout** flow for SOLYD Designer.

It connects three systems:

- **Designer (frontend)** → sends preview/print PNGs
- **Irys (Arweave gateway)** → permanent storage
- **Shopify** → checkout + “orders paid” webhooks

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [End-to-End Flow](#end-to-end-flow)
- [Irys Funding](#irys-funding)
- [Upload Pipeline](#upload-pipeline)
- [Database Schema](#database-schema)
- [Shopify Webhook Security](#shopify-webhook-security)
- [Error Handling & Edge Cases](#error-handling--edge-cases)
- [Environment Variables](#environment-variables)
- [Local Setup & Testing](#local-setup--testing)
- [Observability & Logs](#observability--logs)
- [File Responsibilities](#file-responsibilities)
- [New Developer Checklist](#new-developer-checklist)
- [FAQ](#faq)

---

## Overview

This service:

1. Receives uploads from the Designer at **`POST /api/upload`** (preview + print PNGs).
2. Ensures the Irys wallet is funded (buffer + optional prefund).
3. Uploads both PNGs to Irys with retries and returns public URLs.
4. Inserts a `designs` row in Postgres as **UNPAID**.
5. When Shopify’s **orders/paid** webhook arrives, verifies HMAC and marks the design as **PAID**.

---

## Architecture

### Directory layout

```
server/
  server.js                        # Express entry point (routes + wiring)
  Helpers/
    irysClient.js                  # Irys client (wallet + RPC)
    irysFunding.js                 # Balance check + fund/prefund + mutex
    irysUploadHelper.js            # Upload with retries/backoff + tags
    push_designs_db.js             # INSERT new UNPAID design
    update_designs_db.js           # UPDATE latest design to PAID
    verify_shopify_hmac.js         # Webhook signature verification
  Scripts/
    init-db-designs.js             # Initialize 'designs' table
  README.md                        # This document
```

### Middleware & Routes

```mermaid
flowchart TD
  A[Express App]
  B[verifyShopifyWebhookHmac]
  C[POST /api/upload]
  D[POST /webhooks/shopify/orders-paid]
  E[updateDesignsFromShopifyOrder]
  F[irysFunding + irysUploadHelper]
  G[push_designs_db]

  A --> C
  A --> D
  D --> B
  D --> E
  C --> F
  C --> G
```

- `server.js` wires routes and applies **raw-body parsing** for webhooks.
- `/api/upload` orchestrates **funding**, **upload**, and **DB insert**.
- `/webhooks/shopify/orders-paid` is protected by **HMAC verification**.

---

## End-to-End Flow

### Lifecycle (customer journey)

| Step | Actor            | Action                                       | Output                      |
| ---- | ---------------- | -------------------------------------------- | --------------------------- |
| 1    | Designer (React) | Exports preview + print PNGs                 | FormData POST               |
| 2    | Server           | Validates, uploads to Irys (funds if needed) | Public URLs                 |
| 3    | Server → DB      | Inserts row with `UNPAID`                    | Row created                 |
| 4    | Client           | Redirects to Shopify PDP with `design_url`   | Customer views              |
| 5    | Shopify          | Customer completes checkout                  | `orders/paid` webhook fires |
| 6    | Webhook          | Server verifies HMAC → updates DB            | Row marked `PAID`           |

### Sequence

```mermaid
sequenceDiagram
  participant User
  participant Frontend
  participant Server
  participant Irys
  participant DB
  participant Shopify

  User->>Frontend: Click Purchase
  Frontend->>Server: POST /api/upload (FormData)
  Server->>Irys: Upload preview + print (fund if needed)
  Irys-->>Server: Tx IDs + URLs
  Server->>DB: INSERT design (UNPAID)
  Server-->>Frontend: JSON { customer_design_url, case_back_url }
  Frontend->>Shopify: Redirect to PDP?product_id=...&design_url=...
  Shopify->>Server: POST /webhooks/shopify/orders-paid
  Server->>DB: UPDATE latest design → PAID
  DB-->>Server: OK
```

**Returned JSON (example):**

```json
{
  "design_id": 42,
  "product_id": "123456",
  "customer_design_url": "https://gateway.irys.xyz/...",
  "case_back_url": "https://gateway.irys.xyz/...",
  "payment_status": "UNPAID"
}
```

---

## Irys Funding

**File:** `Helpers/irysFunding.js`
Goal: Prevent uploads from failing due to low funds while minimizing on-chain ops.

**Algorithm:**

1. Estimate upload cost via Irys: `getPrice(totalBytes)`.
2. Check loaded balance: `getLoadedBalance()`.
3. If short → **fund** `shortage + buffer%` (e.g., 10%).
4. Optional **prefund** to a larger target (e.g., request size × 50) to amortize future uploads.
5. Guard funding with a **mutex** (only one funding flow runs concurrently).

**Decision (GitHub-safe Mermaid)**

```mermaid
graph LR
  A[Upload Request] --> B{Enough Funds?}
  B -- Yes --> C[Proceed to Upload]
  B -- No --> D[Fund Shortage plus Buffer]
  D --> E[Prefund to Target optional]
  E --> C
  C --> F[Return URLs plus Insert DB]
```

**Why a mutex?**
Avoids race conditions when multiple uploads arrive simultaneously; prevents double-funding.

---

## Upload Pipeline

**File:** `Helpers/irysUploadHelper.js`

- `uploadWithRetry(buffer, { tags, timeoutMs, maxRetries, baseDelayMs, maxDelayMs })`
- Retries on transient statuses (timeout, 429, 502, 503, 504) with **exponential backoff + jitter**.
- Tags uploads (e.g., `{ product_id, type: "preview"|"print" }`).
- Returns both Irys and Arweave URLs:

  ```json
  {
    "id": "irys_tx_id",
    "irysUrl": "https://gateway.irys.xyz/...",
    "arweaveUrl": "https://arweave.net/..."
  }
  ```

**File:** `Helpers/irysClient.js`
Creates the Irys client using:

- `WALLET_PRIVATE_KEY`
- `RPC_ENDPOINT`
- network selection (dev/prod)

**Happy-path (simplified)**

```
/api/upload
  → validate form parts (product_id, customer_design, case_back_print_file)
  → ensure funding (irysFunding.ensureFunds(totalBytes))
  → upload preview (customer_design) with tags
  → upload print (case_back_print_file) with tags
  → push_designs_db.insert({ prod_id, preview_url, print_url, UNPAID })
  → return JSON to frontend
```

---

## Database Schema

**Script:** `Scripts/init-db-designs.js`

```sql
CREATE TABLE IF NOT EXISTS designs (
  id SERIAL PRIMARY KEY,
  prod_id TEXT NOT NULL,
  preview_url TEXT NOT NULL,
  print_url TEXT NOT NULL,
  upload_time TIMESTAMP DEFAULT NOW(),
  payment_status TEXT DEFAULT 'UNPAID',
  shopify_order_num TEXT,
  payment_id TEXT,
  payment_date TIMESTAMP,
  customer_email TEXT
);
```

**Lifecycle example**

```
id | prod_id | preview_url | print_url | payment_status | upload_time          | payment_date         | shopify_order_num
---|---------|-------------|-----------|----------------|----------------------|----------------------|------------------
42 | 123456  | https://... | https://... | UNPAID        | 2025-10-29 09:22:00 | NULL                 | NULL
→ Shopify webhook →
42 | 123456  | https://... | https://... | PAID          | 2025-10-29 09:22:00 | 2025-10-29 09:50:00 | #1001
```

**DB Helpers**

- `push_designs_db.js` → inserts **UNPAID** row with URLs.
- `update_designs_db.js` → marks _latest_ row for a `prod_id` as **PAID**, storing order metadata.
- Uses pooled connections from `DATABASE_URL`. Local dev usually sets `PGSSLMODE=disable`; production typically enables SSL.

---

## Shopify Webhook Security

**File:** `Helpers/verify_shopify_hmac.js`

- Reads the **raw** request body (don’t JSON-parse first).
- Computes `HMAC-SHA256(rawBody, SHOPIFY_WEBHOOK_SECRET)`.
- Constant-time compare against header `x-shopify-hmac-sha256`.
- On mismatch → **401**.

**Required headers**

- `x-shopify-hmac-sha256`
- `x-shopify-shop-domain`
- `x-shopify-topic`

**Local test (example)**

```bash
# raw.json = exact JSON payload body (no pretty-print)
HMAC=$(cat raw.json | openssl dgst -sha256 -hmac "$SHOPIFY_WEBHOOK_SECRET" -binary | base64)

curl -X POST http://localhost:3000/webhooks/shopify/orders-paid \
  -H "x-shopify-hmac-sha256: $HMAC" \
  -H "x-shopify-shop-domain: solyd.store" \
  -H "x-shopify-topic: orders/paid" \
  --data-binary @raw.json
```

---

## Error Handling & Edge Cases

| Category          | Example                                  | Handling                                                    |
| ----------------- | ---------------------------------------- | ----------------------------------------------------------- |
| Funding shortfall | RPC hiccup during fund                   | Mutex + retries; return 500 on hard fail (frontend retries) |
| Upload timeout    | Gateway 502/503/504                      | `uploadWithRetry` with backoff + jitter                     |
| DB insert fail    | Bad connection / schema mismatch         | 500; logs include SQL + params                              |
| Invalid webhook   | HMAC mismatch / missing headers          | 401 Unauthorized                                            |
| Old design URL    | Webhook references older customer_design | Warn; latest row still marked PAID                          |
| Duplicate uploads | Same `prod_id` rapid-fire uploads        | Rows append-only; “latest wins” pattern                     |

---

## Environment Variables

| Key                              | Description                               |
| -------------------------------- | ----------------------------------------- |
| `PORT`                           | Express port (default `3000`)             |
| `DATABASE_URL`                   | Postgres connection string                |
| `PGSSLMODE`                      | `disable` for local; enable SSL in prod   |
| `WALLET_PRIVATE_KEY`             | Irys wallet private key                   |
| `RPC_ENDPOINT`                   | Solana RPC endpoint used by Irys client   |
| `IRYS_FUND_BUFFER_PERCENT`       | Extra % over required cost (default `10`) |
| `IRYS_PREFUND_TARGET_MULTIPLIER` | Prefund multiplier (default `50`)         |
| `SHOPIFY_WEBHOOK_SECRET`         | Shared secret for webhook HMAC            |
| `NODE_ENV`                       | `development` or `production`             |

**.env.local template**

```ini
PORT=3000
DATABASE_URL=postgres://user:pass@localhost:5432/solyd
PGSSLMODE=disable

WALLET_PRIVATE_KEY=...
RPC_ENDPOINT=https://api.mainnet-beta.solana.com
IRYS_FUND_BUFFER_PERCENT=10
IRYS_PREFUND_TARGET_MULTIPLIER=50

SHOPIFY_WEBHOOK_SECRET=...
NODE_ENV=development
```

---

## Local Setup & Testing

```bash
# 1) Install deps
npm install

# 2) Configure env
# Create from the template above or:
# cp .env.local.example .env.local

# 3) Initialize DB (creates 'designs' table if missing)
node Scripts/init-db-designs.js

# 4) Start server
node server.js
```

**Test upload**

```bash
curl -X POST http://localhost:3000/api/upload \
  -F 'product_id=TEST123' \
  -F 'customer_design=@/tmp/design_square.png;type=image/png' \
  -F 'case_back_print_file=@/tmp/design_print.png;type=image/png'
```

Expected:

```json
{
  "design_id": 1,
  "product_id": "TEST123",
  "customer_design_url": "https://gateway.irys.xyz/...",
  "case_back_url": "https://gateway.irys.xyz/...",
  "payment_status": "UNPAID"
}
```

**Test webhook (with valid HMAC)**

```bash
# Prepare raw.json (captured Shopify payload)
HMAC=$(cat raw.json | openssl dgst -sha256 -hmac "$SHOPIFY_WEBHOOK_SECRET" -binary | base64)

curl -X POST http://localhost:3000/webhooks/shopify/orders-paid \
  -H "x-shopify-hmac-sha256: $HMAC" \
  -H "x-shopify-shop-domain: solyd.store" \
  -H "x-shopify-topic: orders/paid" \
  --data-binary @raw.json
```

---

## Observability & Logs

| Prefix         | Meaning                                   |
| -------------- | ----------------------------------------- |
| ✅ `[UPLOAD]`  | Successful upload steps                   |
| 💸 `[IRYS]`    | Funding and prefund activity              |
| 🗄 `[DB]`       | Insert/Update operations                  |
| ⚠️ `[SHOPIFY]` | Webhook non-critical warnings             |
| 💥 `[ERROR]`   | Fatal errors (upload, fund, DB, webhooks) |

> Tip: tail logs and filter by prefix to follow one phase end-to-end.

---

## File Responsibilities

| File                             | Role                                        |
| -------------------------------- | ------------------------------------------- |
| `server.js`                      | Express app, routes, raw body for webhooks  |
| `Helpers/irysClient.js`          | Irys client creation (wallet + RPC)         |
| `Helpers/irysFunding.js`         | Balance check, fund + prefund (mutex)       |
| `Helpers/irysUploadHelper.js`    | Upload with retry/backoff + metadata tags   |
| `Helpers/push_designs_db.js`     | Insert new **UNPAID** design row            |
| `Helpers/update_designs_db.js`   | Mark latest design **PAID** with order meta |
| `Helpers/verify_shopify_hmac.js` | Webhook signature verification              |
| `Scripts/init-db-designs.js`     | Creates `designs` table                     |

---

## New Developer Checklist

- [ ] Clone repo, create `.env.local`
- [ ] Run `node Scripts/init-db-designs.js` (Postgres table)
- [ ] Start server (`node server.js`)
- [ ] Test `/api/upload` with sample PNGs
- [ ] Confirm URLs resolve via Irys gateway
- [ ] Simulate Shopify webhook (valid HMAC)
- [ ] Confirm latest `designs` row flips to **PAID**
- [ ] Read logs for funding + upload sequence

---

## FAQ

**Q: Why not upload directly to Shopify?**
A: We need permanent storage and customer-shareable URLs; Irys/Arweave provides immutable, long-lived assets.

**Q: What if Irys is slow?**
A: The helper retries with backoff and jitter. If it still fails, the frontend shows an actionable error and the user can retry.

**Q: How do we prevent double charges?**
A: Funding is **mutex-guarded**. Webhook updates are **idempotent** at the DB layer - latest row per product is updated.

---

**Copyright**
© 2025 SOLYD STORE KFT — Nagy Dominik. All rights reserved.

---
