// Components/Preview/PreviewDesign.tsx
// ============================================================================
// Preview & Purchase Modal
// - Shows a high-fidelity marketing preview (composited into a phone frame)
// - Provides "Download" and "Purchase" actions
// - Uploads assets to server and redirects back to Shopify PDP
// ============================================================================

import { useEffect, useState } from 'react';
import styles from './PreviewDesign.module.css';
import previewPhone from '../../assets/img/seeker_mock_edge_camera.png';
import closeIcon from '../../assets/icons/close.png';

// ============================================================================
// Props
// ============================================================================
type Props = {
  open: boolean;

  // pretty / marketing render from exporters.getPreviewPng()
  previewSrc: string | null;

  // production/print render from exporters.getPrintPng()
  printSrc: string | null;

  onClose: () => void;
};

// ============================================================================
// Tunables (visual positioning for composited preview)
// ============================================================================
const CONTENT_INSET_PX = { left: 0, right: 0, top: -100, bottom: 0 };
const CONTENT_SCALE = 0.87;

// ============================================================================
// External endpoints / navigation targets
// (could be moved to env/config later)
// ============================================================================
const SHOPIFY_RETURN_URL =
  'https://solyd.store/products/solyd-custom-phone-case'; // Shopify PDP URL
const SERVER_URL =
  'https://your-server-endpoint.com/api/upload'; //Add your own server endpoint for production use

// ============================================================================
// Helpers (pure functions)
// ============================================================================

/** Read product_id from URL (?product_id=...) */
function getProductIdFromUrl(): string | null {
  try {
    const v = new URLSearchParams(window.location.search).get('product_id');
    const pid = v?.trim();
    return pid && pid.length > 0 ? pid : null;
  } catch {
    return null;
  }
}

/** Load an image and resolve once it's ready */
function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.crossOrigin = 'anonymous';
    img.src = src;
  });
}

/**
 * Composites a design into a phone frame for on-screen marketing.
 * Returns a Blob URL.
 */
async function compositeIntoPhonePreview(
  frameSrc: string,
  designSrc: string
): Promise<string> {
  const [frameImg, designImg] = await Promise.all([
    load(frameSrc),
    load(designSrc),
  ]);

  const fw = frameImg.naturalWidth || frameImg.width;
  const fh = frameImg.naturalHeight || frameImg.height;
  if (!fw || !fh) throw new Error('Frame image has no intrinsic size');

  // ── Preview clamps ──────────────────────────────────────────────────
  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  const PREVIEW_LONG_EDGE = isMobile ? 1280 : 1920; // visual long edge
  const PREVIEW_MAX_MP = isMobile ? 4 : 8; // megapixel ceiling

  // base downscale from frame native to preview target
  const longNative = Math.max(fw, fh);
  let scale = PREVIEW_LONG_EDGE / longNative;

  // resulting preview size
  let W = Math.max(1, Math.round(fw * scale));
  let H = Math.max(1, Math.round(fh * scale));

  // hard megapixel clamp
  const mp = (W * H) / 1_000_000;
  if (mp > PREVIEW_MAX_MP) {
    const s = Math.sqrt(PREVIEW_MAX_MP / mp);
    scale *= s;
    W = Math.max(1, Math.floor(W * s));
    H = Math.max(1, Math.floor(H * s));
  }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable');

  ctx.imageSmoothingEnabled = true;
  (ctx as any).imageSmoothingQuality = 'high';

  // Compute content box in *preview* pixels (apply same scale)
  const inset = {
    left: Math.round(CONTENT_INSET_PX.left * scale),
    right: Math.round(CONTENT_INSET_PX.right * scale),
    top: Math.round(CONTENT_INSET_PX.top * scale),
    bottom: Math.round(CONTENT_INSET_PX.bottom * scale),
  };
  const availW = Math.max(1, W - inset.left - inset.right);
  const availH = Math.max(1, H - inset.top - inset.bottom);
  const boxW = Math.round(availW * CONTENT_SCALE);
  const boxH = Math.round(availH * CONTENT_SCALE);
  const boxX = Math.round((W - boxW) / 2);
  const boxY = Math.round((H - boxH) / 2);

  // Draw the design to fit within the content box
  const drawDesignIntoBox = () => {
    const designRatio =
      (designImg.naturalWidth || designImg.width) /
      (designImg.naturalHeight || designImg.height);
    const targetRatio = boxW / boxH;
    let dw: number, dh: number, dx: number, dy: number;

    if (designRatio > targetRatio) {
      dw = boxW;
      dh = Math.round(dw / designRatio);
      dx = boxX;
      dy = boxY + Math.round((boxH - dh) / 2);
    } else {
      dh = boxH;
      dw = Math.round(dh * designRatio);
      // preserve original horizontal nudge
      dx = boxX + Math.round((boxW - dw) / 4);
      dy = boxY;
    }
    ctx.drawImage(designImg, dx, dy, dw, dh);
  };

  // Composite
  try {
    ctx.clearRect(0, 0, W, H);

    // 1) Draw the design inside the centered content box
    drawDesignIntoBox();

    // 2) Knock out where the phone frame is solid so the design sits "inside"
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(frameImg, 0, 0, W, H);

    // 3) Draw phone frame on top
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(frameImg, 0, 0, W, H);
  } catch {
    // Fallback overlay if masking fails
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    drawDesignIntoBox();
    ctx.drawImage(frameImg, 0, 0, W, H);
  }

  // Produce a Blob URL (lighter than base64)
  const blob: Blob = await new Promise((res, rej) =>
    canvas.toBlob(
      (b) => (b ? res(b) : rej(new Error('toBlob failed'))),
      'image/png'
    )
  );
  const url = URL.createObjectURL(blob);
  return url;
}

/** Convert a dataURL (PNG) into a File for multipart/form-data */
function dataURLtoFile(dataUrl: string, filename: string): File {
  const [meta, b64] = dataUrl.split(',');
  const mimeMatch = /data:(.*?);base64/.exec(meta);
  const mime = mimeMatch?.[1] || 'image/png';
  const binary = atob(b64);
  const len = binary.length;
  const u8 = new Uint8Array(len);
  for (let i = 0; i < len; i++) u8[i] = binary.charCodeAt(i);
  return new File([u8], filename, { type: mime });
}

/**
 * Make a square (e.g. 2048x2048) marketing image for PDP.
 * We'll square the phone mock / preview render.
 */
async function toSquare(
  designSrc: string,
  targetPx = 2048,
  bg: string | null = null
): Promise<string> {
  const img = await load(designSrc);
  const S = targetPx;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable');

  if (bg && bg.trim()) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);
  } else {
    ctx.clearRect(0, 0, S, S);
  }

  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const scale = Math.min(S / iw, S / ih);
  const dw = Math.round(iw * scale);
  const dh = Math.round(ih * scale);
  const dx = Math.round((S - dw) / 2);
  const dy = Math.round((S - dh) / 2);

  (ctx as any).imageSmoothingQuality = 'high';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, 0, 0, iw, ih, dx, dy, dw, dh);

  return canvas.toDataURL('image/png');
}

// ============================================================================
// Component
// ============================================================================
export default function PreviewDesign({
  open,
  previewSrc,
  printSrc,
  onClose,
}: Props) {
  // compositedUrl = Blob URL of "previewSrc composited into previewPhone frame"
  const [compositedUrl, setCompositedUrl] = useState<string | null>(null);
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formatPurchaseError = () =>
    `CLICK HERE: <a href="https://solyd.store/products/solyd-custom-phone-case" target="_blank" rel="noopener noreferrer">product page</a> to reload the designer and be able to purchase your custom case. Don't worry, you won't lose progress, your design will be saved.`;

  // Build composited preview any time modal opens or previewSrc changes
  useEffect(() => {
    let cancelled = false;
    let previousUrl: string | null = null;

    (async () => {
      if (!open || !previewSrc) {
        if (compositedUrl) URL.revokeObjectURL(compositedUrl);
        setCompositedUrl(null);
        return;
      }

      try {
        const url = await compositeIntoPhonePreview(previewPhone, previewSrc);
        if (!cancelled) {
          previousUrl = compositedUrl;
          setCompositedUrl(url);
          if (previousUrl) URL.revokeObjectURL(previousUrl);
        } else {
          URL.revokeObjectURL(url);
        }
      } catch (e) {
        console.error('Preview composite failed:', e);
        if (!cancelled) {
          // fallback: just use previewSrc straight
          if (compositedUrl) URL.revokeObjectURL(compositedUrl);
          setCompositedUrl(null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, previewSrc]);

  // Lock body scroll while modal is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    if (open) document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // `src` = what we actually show to the user in the modal
  const src = compositedUrl || previewSrc || '';

  // Upload to server & redirect back to PDP
  const handlePurchase = async () => {
    try {
      setError(null);
      setIsPurchasing(true);

      // We REQUIRE the print file for production.
      if (!printSrc) throw new Error('No design to upload.');

      const PRODUCT_ID = getProductIdFromUrl();
      if (!PRODUCT_ID) throw new Error('Missing product_id in URL.');

      // Marketing preview for PDP / Shopify
      // Prefer the composited phone render, fall back to previewSrc (then printSrc).
      const marketingPreviewUrl =
        compositedUrl ||
        (previewSrc
          ? await compositeIntoPhonePreview(previewPhone, previewSrc)
          : printSrc);

      // Make square tile for PDP
      const squareUrl = await toSquare(marketingPreviewUrl, 2048, null);

      // Print file = the transparent/colored-back production asset
      const caseBackFile = dataURLtoFile(printSrc, 'case_back_print.png');

      // Customer-facing PDP = squared marketing preview
      const customerDesignFile = dataURLtoFile(
        squareUrl,
        'customer_design.png'
      );

      const form = new FormData();
      form.append('product_id', PRODUCT_ID);
      form.append('customer_design', customerDesignFile);
      form.append('case_back_print_file', caseBackFile);

      const resp = await fetch(SERVER_URL, { method: 'POST', body: form });

      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(
          `Upload failed (${resp.status}): ${text || resp.statusText}`
        );
      }

      const json = await resp.json();
      const designUrl: string | undefined = json?.customer_design_url;
      if (!designUrl)
        throw new Error('Server did not return customer_design_url');

      const url = new URL(SHOPIFY_RETURN_URL);
      url.searchParams.set('product_id', PRODUCT_ID);
      url.searchParams.set('design_url', designUrl);
      window.location.href = url.toString();
    } catch (e: any) {
      console.error(e);
      setError(formatPurchaseError());
      setIsPurchasing(false);
    }
  };

  // Let the user download what they see
  const handleDownload = () => {
    if (!src) return;
    const a = document.createElement('a');
    a.href = src; // works with Blob URLs or dataURLs
    a.download = 'solyd-case-preview.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // Clean up blob URLs
  useEffect(() => {
    return () => {
      if (compositedUrl && compositedUrl.startsWith('blob:')) {
        URL.revokeObjectURL(compositedUrl);
      }
    };
  }, [compositedUrl]);

  // If closed, render nothing
  if (!open) return null;

  // Friendly inline HTML error component
  const FriendlyError = ({ message }: { message: string }) => (
    <div
      className={styles.error}
      role="alert"
      dangerouslySetInnerHTML={{ __html: message }}
    />
  );

  // --------------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------------
  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label="Preview export"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          className={styles.close}
          onClick={onClose}
          aria-label="Close preview"
        >
          <img src={closeIcon} alt="Close" className={styles.closeIcon} />
        </button>

        {/* Visual stage with composited preview */}
        <div className={styles.stage}>
          {src && (
            <img
              className={styles.composite}
              src={src}
              alt="Your design"
              draggable={false}
              loading="eager"
            />
          )}
        </div>

        {/* Error (if any) */}
        {error && <FriendlyError message={error} />}

        {/* Actions */}
        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnGhost}`}
            onClick={handleDownload}
            disabled={isPurchasing}
          >
            Download
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={handlePurchase}
            disabled={isPurchasing}
          >
            {isPurchasing ? 'Purchasing…' : 'Purchase'}
          </button>
        </div>
      </div>
    </div>
  );
}
