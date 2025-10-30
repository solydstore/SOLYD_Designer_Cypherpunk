// ColorPicker.tsx
// ============================================================================
// Small, dependency-free color picker with HEX input, presets, and a modal
// for HSV/HSL/RGB fine-tuning.
// ============================================================================

import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./ColorPicker.module.css";
import eyeDropper from "../../assets/icons/eyedropper.png";

/* ============================================================================
 * Types & Props
 * ========================================================================== */
type Props = {
  /** Current color in #RRGGBB or 'transparent' */
  value?: string;
  /** Called whenever color changes (always #RRGGBB or 'transparent') */
  onChange?: (hex: string) => void;
  /** Optional label (nothing shown if empty/whitespace) */
  label?: string;
};

/* ============================================================================
 * Scalar helpers
 * ========================================================================== */
const clamp255 = (n: number) => Math.min(255, Math.max(0, Math.round(n)));
const toHex2 = (n: number) => clamp255(n).toString(16).padStart(2, "0");
const sanitizeHex = (input: string): string | null => {
  const t = input.trim().replace(/^#?/, "#");
  return /^#[0-9a-fA-F]{6}$/.test(t) ? t.toUpperCase() : null;
};

/* ============================================================================
 * Hue helpers
 *  - keep hue in [0, 359.99] to avoid 360→0 wrap artifacts
 * ========================================================================== */
const H_MAX = 359.99;
const clampHue = (h: number) => {
  const n = ((h % 360) + 360) % 360; // normalize
  return Math.min(H_MAX, Math.max(0, n));
};

/* ============================================================================
 * Conversions
 * ========================================================================== */
// RGB <-> HEX
const rgbToHex = (r: number, g: number, b: number) => `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`;
const hexToRgb = (hex: string): { r: number; g: number; b: number } | null => {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return null;
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
};

// RGB <-> HSL (0..360, 0..100, 0..100)
function rgbToHsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  const d = max - min;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h *= 60;
  }
  return { h, s: s * 100, l: l * 100 };
}
function hslToRgb(h: number, s: number, l: number) {
  h = clampHue(h);
  s = Math.min(1, Math.max(0, s / 100));
  l = Math.min(1, Math.max(0, l / 100));
  if (s === 0) {
    const v = clamp255(l * 255);
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hk = h / 360;
  const tc = [hk + 1 / 3, hk, hk - 1 / 3].map((t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  });
  return { r: clamp255(tc[0] * 255), g: clamp255(tc[1] * 255), b: clamp255(tc[2] * 255) };
}

// RGB <-> HSV (0..360, 0..100, 0..100)
function rgbToHsv(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const v = max;
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d !== 0) {
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h *= 60;
  }
  return { h, s: s * 100, v: v * 100 };
}
function hsvToRgb(h: number, s: number, v: number) {
  h = clampHue(h);
  s = Math.min(1, Math.max(0, s / 100));
  v = Math.min(1, Math.max(0, v / 100));
  const i = Math.floor(h * 6 / 360);
  const f = h * 6 / 360 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  let r=0,g=0,b=0;
  switch (i % 6) {
    case 0: r=v; g=t; b=p; break;
    case 1: r=q; g=v; b=p; break;
    case 2: r=p; g=v; b=t; break;
    case 3: r=p; g=q; b=v; break;
    case 4: r=t; g=p; b=v; break;
    case 5: r=v; g=p; b=q; break;
  }
  return { r: clamp255(r*255), g: clamp255(g*255), b: clamp255(b*255) };
}

/* ============================================================================
 * Component
 * ========================================================================== */
export default function ColorPicker({
  value = "transparent",
  onChange,
  label = "",
}: Props) {
  /* ------------------------------------------------------------------------
   * External value sync → internal `hex`
   * ---------------------------------------------------------------------- */
  const [hex, setHex] = useState<string>(() =>
    value === 'transparent' ? 'transparent' : (sanitizeHex(value || '') || 'transparent')
  );
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (value === 'transparent') {
      if (hex !== 'transparent') setHex('transparent');
      return;
    }
    const ok = sanitizeHex(value || '');
    if (ok && ok !== hex) setHex(ok);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ------------------------------------------------------------------------
   * Derived model: HSV (drives the modal controls)
   *  - base on current hex; when 'transparent', use white as a neutral basis
   * ---------------------------------------------------------------------- */
  const hsv = useMemo(() => {
    const basis = hex === 'transparent' ? '#FFFFFF' : hex;
    const rgb = hexToRgb(basis) || { r: 33, g: 206, b: 153 };
    const { h, s, v } = rgbToHsv(rgb.r, rgb.g, rgb.b);
    return { h: clampHue(h), s, v };
  }, [hex]);

  // Local HSV state used while the modal is open
  const [h, setH] = useState(hsv.h);
  const [s, setS] = useState(hsv.s);
  const [v, setV] = useState(hsv.v);

  // When opening the modal, sync local HSV from current hex
  useEffect(() => {
    if (!isOpen) return;
    setH(hsv.h); setS(hsv.s); setV(hsv.v);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Preview HEX from current HSV sliders
  const previewHex = useMemo(() => {
    const { r, g, b } = hsvToRgb(h, s, v);
    return rgbToHex(r, g, b);
  }, [h, s, v]);

  // Commit a color change to external world (validates/sanitizes)
  const commit = (next: string) => {
    if (next === 'transparent') {
      setHex('transparent');
      onChange?.('transparent');
      return;
    }
    const ok = sanitizeHex(next);
    if (!ok) return;
    setHex(ok);
    onChange?.(ok);
  };

  /* ------------------------------------------------------------------------
   * SV-square interactions (pointer)
   * ---------------------------------------------------------------------- */
  const svRef = useRef<HTMLDivElement | null>(null);
  const svPointer = (e: React.PointerEvent) => {
    const el = svRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    setS(Math.round(x * 100));
    setV(Math.round((1 - y) * 100));
  };
  const svStart = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    svPointer(e);
  };

  /* ------------------------------------------------------------------------
   * Preset colors shown as quick-select bubbles
   * ---------------------------------------------------------------------- */
  const recommended = [
    "#FFFFFF", "#000000", "#579BEE", "#0A2988",
    "#071230", "#D644EC", "#9644EE", "#210743",
  ] as const;

  /* ------------------------------------------------------------------------
   * Render
   * ---------------------------------------------------------------------- */
  return (
    <div className={styles.wrapper}>
      {/* Preset bubbles */}
      <div className={styles.row}>
        <button
          type="button"
          aria-label="Use transparent"
          title="Transparent"
          onClick={() => commit('transparent')}
          className={`${styles.bubble} ${styles.transparentBg} ${hex === 'transparent' ? styles.editing : ''}`}
        />
        {recommended.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Use ${c}`}
            title={c}
            onClick={() => commit(c)}
            className={`${styles.bubble} ${hex === c ? styles.editing : ''} ${c === '#FFFFFF' ? styles.bubbleWhite : ''}`}
            style={{ ['--bubble-color' as any]: c }}
          />
        ))}
      </div>

      {/* Header row: swatch + (optional) label + hex + actions */}
      <div className={styles.headerRow}>
        {label?.trim() ? <div className={styles.headerLabel}>{label}</div> : null}
        <div className={styles.headerRight}>
          <div
            aria-label="Selected color preview"
            className={`${styles.headerPreview} ${hex === 'transparent' ? styles.transparentBg : ''}`}
            style={{ ['--preview-bg' as any]: hex }}
          />
          <input
            aria-label="HEX"
            value={hex}
            onChange={(e) => {
              const raw = e.target.value.startsWith("#")
                ? e.target.value.toUpperCase()
                : "#" + e.target.value.toUpperCase();
              setHex(raw.slice(0, 7));
            }}
            onBlur={() => commit(hex)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit(hex);
            }}
            maxLength={7}
            className={styles.hexInput}
            placeholder="#RRGGBB"
          />
          <button
            type="button"
            onClick={async () => {
              try {
                if ((window as any).EyeDropper) {
                  const ed = new (window as any).EyeDropper();
                  const { sRGBHex } = await ed.open();
                  commit(sRGBHex);
                } else {
                  setIsOpen(true);
                }
              } catch {}
            }}
            className={styles.smallBtn}
            title="Pick a color from screen"
          >
            <img src={eyeDropper} alt="EyeDropper" className={styles.eyeImg}/>
          </button>

          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className={styles.smallBtn}
          >
            Modify color
          </button>
        </div>
      </div>

      {/* Modal */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className={styles.modalOverlay}
          onClick={() => setIsOpen(false)}
        >
          <div
            className={styles.modalCard}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalLeft}>
              <div
                ref={svRef}
                onPointerDown={svStart}
                onPointerMove={(e) => e.buttons === 1 && svPointer(e)}
                className={styles.svSquare}
                style={{ ['--sv-hue' as any]: h }}  // use raw hue for perfect match
              >
                <div className={styles.svWhiteGrad} />
                <div className={styles.svBlackGrad} />
                <div
                  className={styles.svHandle}
                  style={{ ['--s' as any]: s, ['--v' as any]: v }}
                />
              </div>

              <div className={styles.fieldsGrid}>
                {/* Live preview swatch */}
                <div
                  className={styles.previewBox}
                  style={{ ['--preview-hex' as any]: previewHex }}
                />

                {/* HEX input (RRGGBB) */}
                <div className={styles.fieldsCol}>
                  <div className={styles.hexRow}>
                    <label className={styles.fieldLabel}>HEX</label>
                    <input
                      aria-label="HEX (RRGGBB)"
                      value={previewHex.replace("#", "")}
                      onChange={(e) => {
                        const raw = "#" + e.target.value.replace(/[^0-9a-fA-F]/g, "");
                        const fit = raw.slice(0, 7).toUpperCase();
                        const ok = sanitizeHex(fit);
                        if (ok) {
                          const rgb = hexToRgb(ok)!;
                          const nhsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
                          setH(clampHue(nhsv.h)); setS(nhsv.s); setV(nhsv.v);
                        }
                      }}
                      maxLength={6}
                      className={styles.hexModalInput}
                      placeholder="RRGGBB"
                    />
                  </div>

                  {/* RGB triplet */}
                  {(() => {
                    const { r, g, b } = hsvToRgb(h, s, v);
                    return (
                      <div className={styles.rgbRow}>
                        <label className={styles.fieldLabel}>RGB</label>
                        {(["R", "G", "B"] as const).map((ch, idx) => {
                          const val = idx === 0 ? r : idx === 1 ? g : b;
                          return (
                            <input
                              key={ch}
                              type="number"
                              min={0}
                              max={255}
                              value={val}
                              onChange={(e) => {
                                const nv = clamp255(Number(e.target.value));
                                const nr = idx === 0 ? nv : r;
                                const ng = idx === 1 ? nv : g;
                                const nb = idx === 2 ? nv : b;
                                const nhsv = rgbToHsv(nr, ng, nb);
                                setH(clampHue(nhsv.h)); setS(nhsv.s); setV(nhsv.v);
                              }}
                              className={styles.numInput}
                            />
                          );
                        })}
                      </div>
                    );
                  })()}

                  {/* HSL triplet */}
                  {(() => {
                    const { r, g, b } = hsvToRgb(h, s, v);
                    const { h: hh, s: hs, l } = rgbToHsl(r, g, b);
                    return (
                      <div className={styles.hslRow}>
                        <label className={styles.fieldLabel}>HSL</label>
                        {[
                          { key: "H", min: 0, max: 360, val: Math.round(hh) },
                          { key: "S", min: 0, max: 100, val: Math.round(hs) },
                          { key: "L", min: 0, max: 100, val: Math.round(l) },
                        ].map((conf, idx) => (
                          <input
                            key={conf.key}
                            type="number"
                            min={conf.min}
                            max={conf.max}
                            value={conf.val}
                            onChange={(e) => {
                              const vnum = Number(e.target.value);
                              const nh = idx === 0 ? vnum : Math.round(hh);
                              const ns = idx === 1 ? vnum : Math.round(hs);
                              const nl = idx === 2 ? vnum : Math.round(l);
                              const { r: nr, g: ng, b: nb } = hslToRgb(nh, ns, nl);
                              const nhsv = rgbToHsv(nr, ng, nb);
                              setH(clampHue(nhsv.h)); setS(nhsv.s); setV(nhsv.v);
                            }}
                            className={styles.numInput}
                          />
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* Hue slider (vertical by default; horizontal on very small screens) */}
            <div className={styles.hueCol}>
              <div
                className={styles.hueSlider}
                // Tell JS if we're in horizontal mode via a media query check
                data-horizontal={window.matchMedia("(max-width: 400px)").matches || undefined}
                onPointerDown={(e) => {
                  const slider = e.currentTarget as HTMLDivElement;
                  const rect = slider.getBoundingClientRect();
                  const horizontal = slider.dataset.horizontal !== undefined;

                  if (horizontal) {
                    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                    setH(clampHue(x * 360));
                  } else {
                    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
                    setH(clampHue(y * 360));
                  }

                  (e.currentTarget as Element).setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1) return;
                  const slider = e.currentTarget as HTMLDivElement;
                  const rect = slider.getBoundingClientRect();
                  const horizontal = slider.dataset.horizontal !== undefined;

                  if (horizontal) {
                    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                    setH(clampHue(x * 360));
                  } else {
                    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
                    setH(clampHue(y * 360));
                  }
                }}
              >
                <div className={styles.hueMarker} style={{ ['--h' as any]: h }} />
              </div>
            </div>

            {/* Footer actions */}
            <div className={styles.modalFooter}>
              <button type="button" onClick={() => setIsOpen(false)} className={styles.btnClose}>
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const { r, g, b } = hsvToRgb(h, s, v);
                  const hHex = rgbToHex(r, g, b);
                  setHex(hHex);
                  onChange?.(hHex);
                  setIsOpen(false);
                }}
                className={styles.btnApply}
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
