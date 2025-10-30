// Utils/canvasExport.ts
// ============================================================================
// Small canvas utilities used by the exporter
// - loadImage: Promise-based image loader with CORS-safe defaults
// - roundedRect: Path helper to draw a rectangle with rounded corners
// ============================================================================

/**
 * Load an image and resolve with the HTMLImageElement.
 * Sets crossOrigin='anonymous' so it can be safely drawn to canvas
 * (assuming the server sends appropriate CORS headers).
 */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * Add a rounded-rectangle path to the given 2D context.
 * Call ctx.clip(), ctx.fill(), or ctx.stroke() after this, as needed.
 */
export function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
