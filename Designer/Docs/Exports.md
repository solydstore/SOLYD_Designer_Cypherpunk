# 📦 Export & Purchase Flow - From Canvas to Shopify

This document explains **only** the export, upload, and purchase redirection flow. It assumes you’ve read `DesignerPanel.md` for how the PNGs are produced (we won’t repeat exporter internals here).

Covers:

- What gets exported and why there are **two** renders
- How the **Preview & Purchase** modal composes a marketing mock
- How assets are **uploaded** to the server (multipart form)
- How we **redirect back to Shopify** with the customer’s design
- **Downloads**, **error handling**, **performance**, and **edge cases**

---

## 🧾 Artifacts Produced by the Exporter

When the user clicks **Review Design** in the sidebar, `App` calls the registered exporter (see `DesignerPanel.md`). Two data-URLs are returned and passed into the modal:

- **`previewSrc`** - “pretty”/marketing render for on-screen preview (has bg color / phone-window look)
- **`printSrc`** - production/print render (transparent/alpha or solid as needed by print)

Both are PNG data-URLs. The modal (`Components/Preview/PreviewDesign.tsx`) is responsible for **compositing a phone mock** for on-screen display and **preparing upload files**.

---

## 🖼️ What the Modal Does (PreviewDesign)

The modal shows a high-fidelity preview and exposes two actions: **Download** and **Purchase**.

### 1) Composited marketing preview

For visual polish in the modal (and as a base for a Shopify thumbnail), the code composites the design into a phone frame image:

```
previewSrc ──► compositeIntoPhonePreview(frame, previewSrc) ──► Blob URL
```

Key details:

- **Frame assets**: `seeker_mock_edge_camera.png` (front composite)
- **Placement**: `CONTENT_INSET_PX` and `CONTENT_SCALE` tune the phone-window bounding box inside the frame.
- **Sizing**: Downscales to a **display-appropriate long edge** (≤1920 desktop, ≤1280 mobile) and caps megapixels (≤8MP desktop, ≤4MP mobile) for performance.
- **Masking**: Uses `destination-out` to knockout non-window areas, then draws frame over the design.
- **Cleanup**: Blob URLs are revoked on change/unmount to avoid leaks.

If compositing fails (e.g., CORS on assets), the modal falls back to showing the `previewSrc` directly.

### 2) “Download” button

Downloads **exactly what the user sees in the modal**:

- If a composite Blob URL exists → downloads that.
- Else → downloads `previewSrc`.

Filename: `solyd-case-preview.png`.

---

## 🛒 Purchase: Upload to Server, Then Redirect to Shopify

Clicking **Purchase** orchestrates: validation → preparation → upload → redirect.

### A) Validation

- **Require** `printSrc`. If absent, error.
- **Require** `product_id` in the URL query (e.g., `?product_id=XXXX`). If absent, error.

> The modal shows a helpful inline HTML error with a link back to the product page.

### B) Prepare upload files

We send **two** files:

1. **`customer_design`** - A **square** PNG (~2048×2048) for Shopify’s PDP/thumbnail.

   - Built from the composited preview when possible (fallback: `previewSrc` or `printSrc`)
   - Squared via `toSquare(url, 2048, bg)`; background is `transparent` by default

2. **`case_back_print_file`** - The **print-ready** PNG

   - Built directly from `printSrc`
   - Preserves alpha and exact geometry for manufacturing

Implementation detail:

```ts
// Convert data URLs into File objects for multipart/form-data
const caseBackFile = dataURLtoFile(printSrc, "case_back_print.png");
const customerDesignFile = dataURLtoFile(squareUrl, "customer_design.png");
```

### C) Upload (multipart/form-data)

**Endpoint** (currently hard-coded; consider moving to env):

```
POST https://solyd-custom-case-init-manager-bcd00a837d46.herokuapp.com/api/upload
```

**Form fields**:

| Field name             | Type | Description                           |
| ---------------------- | ---- | ------------------------------------- |
| `product_id`           | text | Shopify product id (from page query)  |
| `customer_design`      | file | 2048×2048 marketing image (PNG)       |
| `case_back_print_file` | file | Print-ready PNG (transparent allowed) |

**Expected response** (JSON):

```json
{
  "customer_design_url": "https://.../path/to/customer_design.png"
}
```

If the response is not `2xx`, or the body lacks `customer_design_url`, we surface an error and keep the modal open.

> **Note:** The server is expected to store both assets (or at least the marketing one) and return a public `customer_design_url` used by Shopify.

### D) Redirect back to Shopify PDP

After a successful upload, we navigate to the configured PDP with the **product id** and **design url**:

```
GET https://solyd.store/products/solyd-custom-phone-case
    ?product_id=<SAME_PRODUCT_ID>
    &design_url=<customer_design_url>
```

This hands control back to Shopify. The PDP should read `design_url` to:

- Show the live customer design image
- Optionally store it in the cart line item properties for fulfillment

> The PDP-side code (Liquid/JS) is not in this repo. Ensure your Shopify theme reads these params.

---

## 🔐 Security, CORS & Robustness Notes

- The modal uses `img.crossOrigin = 'anonymous'` when loading design and frame images for compositing. **Make sure frames/assets are CORS-allowed** (or the composite fallback will kick in).
- **Large PNGs**: the exporter targets ~4K long edge; uploads can be tens of MB. If your backend or Shopify pipeline has limits, add server-side resizing or client-side downscale before upload.
- **Blob URL lifecycle**: always revoked on change/unmount to avoid memory leaks.
- **Failure paths**: any thrown error in purchase flow shows a “Click here” message linking back to the PDP; the user’s design in localStorage remains intact.

---

## 🧪 Testing the Upload Flow

### Local checklist

1. Load the designer with a **valid** `?product_id=XXXX` in the URL.
2. Make a composition and click **Review Design** → modal opens.
3. Verify preview shows **composited** phone frame.
4. Click **Download** and open the file - it should match the modal.
5. Click **Purchase**:

   - Network tab: one `POST` with `multipart/form-data`
   - Response JSON has `customer_design_url`
   - Browser redirects to PDP with `product_id` + `design_url` query params

### Backend smoke test (cURL)

> Replace placeholders with a small valid PNG and a real product id.

```bash
curl -X POST \
  'https://solyd-custom-case-init-manager-bcd00a837d46.herokuapp.com/api/upload' \
  -F 'product_id=TEST123' \
  -F 'customer_design=@/path/to/square_customer.png;type=image/png' \
  -F 'case_back_print_file=@/path/to/print_alpha.png;type=image/png'
```

Expect a JSON body containing `customer_design_url`.

---

## ⚙️ Configuration Reference

> These are **currently constants** in the modal for simplicity. Consider moving to `.env` + Vite.

- **Server**:

  - `SERVER_URL = https://solyd-custom-case-init-manager-bcd00a837d46.herokuapp.com/api/upload`

- **Shopify PDP**:

  - `SHOPIFY_RETURN_URL = https://solyd.store/products/solyd-custom-phone-case`

- **Phone preview composition**:

  - `CONTENT_INSET_PX = { left: 0, right: 0, top: -100, bottom: 0 }`
  - `CONTENT_SCALE = 0.87`
  - Mobile/desktop preview limits (long edge + MP caps) inside `compositeIntoPhonePreview(...)`

---

## 🧠 Why these choices?

- **Two renders**:

  - `printSrc` must be **pixel-perfect** and preserve alpha for manufacturing.
  - `previewSrc` is tuned for on-screen aesthetics (bg, mockup look).

- **Square marketing image** (`customer_design`):

  - Shopify grids and PDP thumbnails look best with a square source.
  - We generate it client-side to keep the backend simple.

- **Redirect with query params**:

  - Keeps the app stateless; Shopify remains the source of truth for the product context.

---

## 🧱 Edge Cases & Fallbacks

- **Missing `product_id`**: stop purchase, show call-to-action to reload PDP.
- **No `printSrc`**: stop purchase; the print file is mandatory.
- **Composite failure (CORS/image errors)**: fall back to plain `previewSrc`.
- **Network or server error**: keep modal open; show friendly HTML error with a PDP link.
- **Mobile devices**: composite preview is smaller (≤1280 long edge) to keep memory usage low.

---

## 🔌 Where the Exports Come From (Pointer)

- The functions that generate `getPreviewPng()` / `getPrintPng()` are registered via the **DesignerPanel exporter hook**. See **DesignerPanel.md** for the rasterization pipeline and geometry mapping. This export doc intentionally focuses on the **post-export** path (preview, upload, Shopify redirect).

---

## ✅ Developer Checklist Before Shipping

- [ ] PDP URL includes `?product_id=...` in **every** entry route.
- [ ] Server accepts multipart fields and returns `customer_design_url`.
- [ ] CORS is configured for frame/design assets used in compositing.
- [ ] Upload size/time acceptable on mobile networks (consider downscaling if needed).
- [ ] PDP theme reads `design_url` and displays it on the product page / cart.
- [ ] Download produces exactly the visible preview.

---
