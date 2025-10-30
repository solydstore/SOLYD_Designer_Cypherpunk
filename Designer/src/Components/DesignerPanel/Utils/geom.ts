// Utils/geom.ts
// ============================================================================
// Geometry + math helpers (no React)
// - clamp01: clamp to [0, 1]
// - clamp: clamp to [min, max]
// - normalizeDeg: wrap degrees into [0, 360)
// - distance: pointer-to-pointer Euclidean distance
// - angle: angle (deg) from pointer a → b
// - layerCenterPx: convert % coords to absolute px in host
// ============================================================================

/** Clamp a number to the inclusive range [0, 1]. */
export function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}

/** Clamp a number to the inclusive range [min, max]. */
export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

/** Normalize degrees into the range [0, 360). */
export function normalizeDeg(d: number) {
  let x = d % 360;
  if (x < 0) x += 360;
  return x;
}

/** Euclidean distance between two PointerEvent positions. */
export function distance(a: PointerEvent, b: PointerEvent) {
  const dx = a.clientX - b.clientX;
  const dy = a.clientY - b.clientY;
  return Math.hypot(dx, dy);
}

/** Angle in degrees from pointer `a` to pointer `b`. */
export function angle(a: PointerEvent, b: PointerEvent) {
  return (Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX) * 180) / Math.PI;
}

/**
 * Convert layer percentage coordinates to absolute pixels within the host.
 * Returns the center point (x, y) in viewport pixel space.
 */
export function layerCenterPx(host: HTMLDivElement | null, leftPct: number, topPct: number) {
  if (!host) return { x: 0, y: 0 };
  const r = host.getBoundingClientRect();
  return { x: r.left + r.width * leftPct, y: r.top + r.height * topPct };
}
