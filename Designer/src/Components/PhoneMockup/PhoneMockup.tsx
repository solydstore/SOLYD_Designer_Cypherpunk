// Components/PhoneMockup/PhoneMockup.tsx
// ============================================================================
// Phone Mockup
// - Defines a single “design window” area inside a phone frame
// - Renders a transparent/specified background within that window
// - Keeps a chrome overlay (frame image) perfectly aligned via portals
// ============================================================================

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './PhoneMockup.module.css';

// ============================================================================
// Assets
// ============================================================================
import framePng from '../../assets/img/seeker_back_mock.png';         // Frame (edge + camera)
import phoneBackPng from '../../assets/img/transparent_edited.png';   // Transparent phone back image

// ============================================================================
// Types
// ============================================================================
type Rect = { left: number; top: number; width: number; height: number };

// ============================================================================
// Overlay chrome (frame) rendered into a portal above the canvas
// ============================================================================
function PhoneChrome({
  targetId,
  rect,
  frameSrc,
}: {
  targetId: string;
  rect: Rect | null;
  frameSrc: string;
}) {
  if (typeof window === 'undefined') return null;
  const target = document.getElementById(targetId);
  if (!target || !rect) return null;

  return createPortal(
    <div
      className={styles.frameWrap}
      style={{
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      }}
      aria-hidden="true"
    >
      <img src={frameSrc} alt="Phone frame" className={styles.phoneFrame} draggable={false} />
    </div>,
    target
  );
}

// ============================================================================
// Printable window geometry (percent-based inside the frame image)
// Measure once in a graphics tool and update these constants accordingly.
// For your 1514×754 image and 35/43/30/30 px rim measurements.
// ============================================================================
const FRAME_W = 754;
const FRAME_H = 1514;

const WINDOW = {
  left: (33 / FRAME_W) * 100,                     // ≈ 4.64%
  top: (30 / FRAME_H) * 100,                      // ≈ 1.98%
  width: ((FRAME_W - 74) / FRAME_W) * 100,        // ≈ 88.8%
  height: ((FRAME_H - 30 - 28) / FRAME_H) * 100,  // ≈ 96.0%
  radius: 7,                                      // visual corner radius
};

// ============================================================================
// Component
// ============================================================================
export default function PhoneMockup({
  frameSrc = framePng,
  bgColor = 'transparent',
}: {
  frameSrc?: string;
  bgColor?: string; // "#RRGGBB" or "transparent"
}) {
  // --------------------------------------------------------------------------
  // Refs & state
  // --------------------------------------------------------------------------
  const mockRef = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<Rect | null>(null);

  // Read the frame image natural size so the container uses the exact aspect ratio
  const [frameSize, setFrameSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => setFrameSize({ w: img.naturalWidth || 370, h: img.naturalHeight || 743 });
    img.src = frameSrc;
  }, [frameSrc]);

  // Keep overlay aligned with the mockup on resize/scroll/layout changes
  useLayoutEffect(() => {
    const el = mockRef.current;
    if (!el) return;

    const update = () => {
      const r = el.getBoundingClientRect();
      setRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, []);

  // Aspect ratio style (fallback before frame image loads)
  const aspectStyle = useMemo(() => {
    const w = frameSize?.w ?? 370;
    const h = frameSize?.h ?? 743;
    return { aspectRatio: `${w} / ${h}` } as React.CSSProperties;
  }, [frameSize]);

  // Background of the window: if transparent, show the back image; else solid color
  const windowStyle = useMemo(() => {
    const vars: React.CSSProperties = {
      ['--win-left' as any]: WINDOW.left,
      ['--win-top' as any]: WINDOW.top,
      ['--win-width' as any]: WINDOW.width,
      ['--win-height' as any]: WINDOW.height,
      ['--win-radius' as any]: WINDOW.radius,
      ['--case-color' as any]: bgColor === 'transparent' ? 'transparent' : bgColor,
      ['--case-bg' as any]: bgColor === 'transparent' ? `url("${phoneBackPng}")` : 'none',
    };
    return vars;
  }, [bgColor]);

  // --------------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------------
  return (
    <>
      <div className={styles.centerWrap}>
        <div ref={mockRef} className={styles.mockupContainer} style={aspectStyle}>
          {/* Single source of truth for the design area */}
          <div
            className={styles.phoneWindow}
            data-phone-window
            data-export-target="phone"
            style={windowStyle}
          />
        </div>
      </div>

      {/* Frame rendered on top, using the same rect */}
      <PhoneChrome targetId="chrome-overlay" rect={rect} frameSrc={frameSrc} />
    </>
  );
}
