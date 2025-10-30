// Hooks/UseExporter.ts
// ============================================================================
// Exporter hook for rendering case previews and print-ready PNGs.
// ============================================================================

import { useEffect, useRef } from 'react';
import { loadImage, roundedRect } from '../Utils/canvasExport';

// ============================================================================
// Types
// ============================================================================
type Layer = {
  id: string;
  src: string;
  leftPct: number;   // stored relative to the HOST, not the phone window
  topPct: number;
  widthPx?: number;
  mirrorX?: boolean;
};

type GetXfNow = (id: string) => { scale: number; rotation: number };

// how we compute corner radius in output pixel space
type CornerRadiusStrategy =
  | { type: 'byLongEdgePx'; radiusAtLongEdgePx: number }
  | { type: 'byShortEdgePct'; pct: number }
  | { type: 'none' };

type ExporterOpts = {
  /** Long edge of the phone window in output pixels. Ex: 1920 or 3840. */
  targetLongEdgePx?: number;

  /** Device-agnostic rounded corner logic */
  cornerRadiusStrategy?: CornerRadiusStrategy;

  /** If false, we'll return a Blob URL instead of dataURL. (You can keep true/default.) */
  returnDataUrl?: boolean;
};

// what DesignerPanel will get back
export type ExporterHandles = {
  /** High-res production art for printing on the case. */
  getPrintPng: () => Promise<string>;
  /** Marketing / review mock. Always shows a back even if bgColor is 'transparent'. */
  getPreviewPng: () => Promise<string>;
};

// ============================================================================
// Hook
// ============================================================================
export function useExporter<T extends HTMLElement>(
  hostRef: React.RefObject<T | null>,
  layers: Layer[],
  getXfNow: GetXfNow,
  registerExporter?: (fns: ExporterHandles) => void,
  bgColor?: string,
  opts?: ExporterOpts
) {
  // keep latest state in refs so exporter reads fresh values
  const layersRef = useRef(layers);
  useEffect(() => { layersRef.current = layers; }, [layers]);

  const bgColorRef = useRef(bgColor || '');
  useEffect(() => { bgColorRef.current = bgColor || ''; }, [bgColor]);

  const optsRef = useRef(opts);
  useEffect(() => { optsRef.current = opts; }, [opts]);

  // single internal renderer that can act in two modes
  const renderRef = useRef<null | ((mode: 'preview' | 'print') => Promise<string>)>(null);

  if (renderRef.current === null) {
    renderRef.current = async (mode: 'preview' | 'print'): Promise<string> => {
      if (!hostRef.current) throw new Error('No host');

      const hostEl  = hostRef.current as HTMLElement;
      const phoneEl = hostEl.querySelector('[data-export-target="phone"]') as HTMLElement | null;
      if (!phoneEl) throw new Error('No phone element found');

      const hostRect  = hostEl.getBoundingClientRect();
      const phoneRect = phoneEl.getBoundingClientRect();

      // ─────────────────────────────────────────────
      // Pixel geometry / sizing
      // If targetLongEdgePx is set, we "lock" that long edge,
      // no DPR multiplier (so exports are consistent across devices).
      // Otherwise we fall back to DPR * CSS size.
      // ─────────────────────────────────────────────
      const wantLong = optsRef.current?.targetLongEdgePx;
      const phoneLongCss = Math.max(phoneRect.width, phoneRect.height);

      // DPR logic: fixed-size export ignores DPR so that 1920 == 1920 everywhere.
      const dpr = wantLong ? 1 : Math.max(1, Math.floor(window.devicePixelRatio || 1));

      let upscale = 1;
      if (
        Number.isFinite(wantLong) &&
        (wantLong as number) > 0 &&
        phoneLongCss > 0
      ) {
        upscale = (wantLong as number) / phoneLongCss;
      }

      const scale = dpr * upscale;
      const W = Math.max(1, Math.round(phoneRect.width  * scale));
      const H = Math.max(1, Math.round(phoneRect.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No 2D context');

      ctx.imageSmoothingEnabled = true;
      // @ts-ignore - not in all TS DOM libs
      if (ctx.imageSmoothingQuality) ctx.imageSmoothingQuality = 'high';

      // ─────────────────────────────────────────────
      // Corner radius calculation (radiusOut)
      // This is your "nice corner on every device" logic.
      // KEEP THIS.
      // ─────────────────────────────────────────────
      const strat = optsRef.current?.cornerRadiusStrategy;
      let radiusOut = 0;

      if (!strat) {
        // default: ~6% of the short edge
        radiusOut = Math.min(W, H) * 0.06;
      } else if (strat.type === 'none') {
        radiusOut = 0;
      } else if (strat.type === 'byShortEdgePct') {
        const pct = Math.max(0, Math.min(1, strat.pct));
        radiusOut = Math.min(W, H) * pct;
      } else if (strat.type === 'byLongEdgePx') {
        // scale the given radius proportionally to our actual long edge
        const wantLongActual = wantLong && wantLong > 0 ? wantLong : Math.max(W, H);
        const k = strat.radiusAtLongEdgePx / wantLongActual;
        radiusOut = k * Math.max(W, H);
      }

      if (radiusOut > 0) {
        ctx.save();
        roundedRect(ctx, 0, 0, W, H, radiusOut);
        ctx.clip();
      }

      // ─────────────────────────────────────────────
      // BACKGROUND DRAW LOGIC (this is the key difference)
      // ─────────────────────────────────────────────
      const chosen = (bgColorRef.current || '').trim().toLowerCase();

      if (mode === 'preview') {
        // Preview should ALWAYS look like a real phone in a case.
        // Priority:
        //   1. If user picked a solid color (not 'transparent'), fill with that.
        //   2. Otherwise (transparent bg), fall back to whatever phoneEl shows
        //      (e.g. the static case back / mock texture image via CSS background-image).
        if (chosen && chosen !== 'transparent') {
          ctx.fillStyle = chosen;
          ctx.fillRect(0, 0, W, H);
        } else {
          // try to read phoneEl background-image and draw it stretched
          try {
            const cs = getComputedStyle(phoneEl);
            const bgImg = cs.backgroundImage || '';
            const m = /^url\((["']?)(.*?)\1\)/i.exec(bgImg);
            const url = m?.[2];
            if (url) {
              const bg = await loadImage(url);
              ctx.drawImage(bg, 0, 0, W, H);
            } else {
              // no bg image? leave transparent fallback
              ctx.clearRect(0, 0, W, H);
            }
          } catch {
            ctx.clearRect(0, 0, W, H);
          }
        }
      } else {
        // mode === 'print'
        // Print file must be ready for production:
        // - If user actually chose a color, fill with it.
        // - If user chose "transparent", DO NOT draw any phone mock bg.
        if (chosen && chosen !== 'transparent') {
          ctx.fillStyle = chosen;
          ctx.fillRect(0, 0, W, H);
        } else {
          // fully transparent back
          ctx.clearRect(0, 0, W, H);
        }
      }

      // ─────────────────────────────────────────────
      // Draw user layers (same for preview + print)
      // We convert each layer's % position in host space
      // into export pixels inside the phone window.
      // ─────────────────────────────────────────────
      for (const l of layersRef.current) {
        // Percent -> host CSS px
        const hostXpx = l.leftPct * hostRect.width;
        const hostYpx = l.topPct  * hostRect.height;

        // Host px -> phone-local CSS px
        // NOTE: phoneRect/hostRect are viewport-relative. We want coords local to phoneRect.
        // phoneLocalX = hostXpx - (phoneRect.left - hostRect.left)
        // phoneLocalY = hostYpx - (phoneRect.top  - hostRect.top)
        const phoneLocalX = hostXpx - (phoneRect.left - hostRect.left);
        const phoneLocalY = hostYpx - (phoneRect.top  - hostRect.top);

        // Phone-local CSS px -> output px
        const localX = phoneLocalX * scale;
        const localY = phoneLocalY * scale;

        // Load art
        const img = await loadImage(l.src);

        // Transform info
        const baseWcss = l.widthPx ?? 280; // keep in sync with editor default
        const { scale: sRaw, rotation } = getXfNow(l.id);
        const s = Number.isFinite(sRaw) ? sRaw : 1;
        const rDeg = Number.isFinite(rotation) ? rotation : 0;

        // Final scaled draw size in export pixels
        const drawW = baseWcss * scale * s;
        const ar = img.naturalWidth > 0
          ? img.naturalWidth / img.naturalHeight
          : 1;
        const drawH = drawW / ar;

        ctx.save();
        ctx.translate(localX, localY);

        if (l.mirrorX) {
          ctx.scale(-1, 1);
        }

        ctx.rotate((rDeg * Math.PI) / 180);
        ctx.drawImage(
          img,
          -drawW / 2,
          -drawH / 2,
          drawW,
          drawH
        );
        ctx.restore();
      }

      // undo clip save
      if (radiusOut > 0) {
        ctx.restore();
      }

      // ─────────────────────────────────────────────
      // Return the image
      // ─────────────────────────────────────────────
      const returnDataUrl = optsRef.current?.returnDataUrl !== false;
      if (returnDataUrl) {
        // alpha preserved, so print mode stays transparent if bgColor == 'transparent'
        return canvas.toDataURL('image/png');
      } else {
        const blob: Blob = await new Promise((res, rej) =>
          canvas.toBlob(
            (b) => (b ? res(b) : rej(new Error('toBlob failed'))),
            'image/png'
          )
        );
        const url = URL.createObjectURL(blob);
        return url; // NOTE: caller should revokeObjectURL when done
      }
    };
  }

  // Give App two specific helpers it can call
  useEffect(() => {
    if (!registerExporter || !renderRef.current) return;

    const fns: ExporterHandles = {
      getPreviewPng: () => renderRef.current!('preview'),
      getPrintPng:   () => renderRef.current!('print'),
    };

    registerExporter(fns);
  }, [registerExporter]);
}
