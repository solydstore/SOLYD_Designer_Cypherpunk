// TransformHandles.tsx
// ============================================================================
// Overlay UI for a selected layer: draws a non-interactive outline and
// interactive controls (rotate / scale / delete / optional remove-bg / mirror).
// Renders into two separate overlay portals (#ui-overlay and #ui-controls).
// ============================================================================

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './DesignerPanel.module.css';

// ============================================================================
// Assets
// ============================================================================
import rotateIcon from '../../assets/icons/refresh.png';
import scaleIcon  from '../../assets/icons/expand.png';
import deleteIcon from '../../assets/icons/close.png';

// ============================================================================
// Types
// ============================================================================
type HostRef = { current: HTMLDivElement | null };

type Props = {
  hostRef: HostRef;
  layerId: string;
  selected: boolean;

  onRotateDown: (e: React.PointerEvent) => void;
  onScaleDown: (e: React.PointerEvent) => void;
  onDelete: () => void;

  onMirror?: () => void;

  // Optional background removal hook
  onRemoveBg?: () => Promise<void> | void;
  removeBgBusy?: boolean;
};

// ============================================================================
// Component
// ============================================================================
export function TransformHandles({
  hostRef,
  layerId,
  selected,
  onRotateDown,
  onScaleDown,
  onDelete,
  onRemoveBg,
  onMirror,
  removeBgBusy = false,
}: Props) {
  // ==========================================================================
  // Portal targets
  //  - frameOverlayEl: pointer-events: none; draws the purple outline
  //  - controlsOverlayEl: pointer-events: auto; interactive handles & tools
  // ==========================================================================
  const frameOverlayEl =
    typeof window !== 'undefined' ? document.getElementById('ui-overlay') : null;

  const controlsOverlayEl =
    typeof window !== 'undefined' ? document.getElementById('ui-controls') : null;

  // ==========================================================================
  // Measured frame for the selected layer (in panel coordinates)
  // rotation is visually applied on the layer box already, so we keep 0 here.
  // invScale maintains constant on-screen handle sizes while zooming.
  // ==========================================================================
  const [frame, setFrame] = useState<{
    x: number; y: number; w: number; h: number; rotation?: number; invScale?: number
  }>({ x: 0, y: 0, w: 0, h: 0, rotation: 0, invScale: 1 });

  // Measure the layer’s box whenever selection or layout changes
  useEffect(() => {
    if (!selected || !hostRef.current) return;

    const host = hostRef.current;
    const layer = host.querySelector(
      `[data-layer-id="${CSS.escape(layerId)}"]`
    ) as HTMLElement | null;
    const box = layer?.querySelector('[data-layer-box]') as HTMLElement | null;
    if (!layer || !box) return;

    const read = () => {
      const hostRect = host.getBoundingClientRect();
      const boxRect = box.getBoundingClientRect();
      const style = getComputedStyle(box);
      const inv = parseFloat(style.getPropertyValue('--invScale') || '1') || 1;
      setFrame({
        x: boxRect.left - hostRect.left,
        y: boxRect.top - hostRect.top,
        w: boxRect.width,
        h: boxRect.height,
        rotation: 0, // rotation is already baked into the box transform
        invScale: inv,
      });
    };

    // initial read
    read();

    // observe size changes
    const ro = new ResizeObserver(read);
    ro.observe(host);
    ro.observe(box);

    // observe style/class changes that might affect geometry
    const mo = new MutationObserver(read);
    mo.observe(layer, { attributes: true, attributeFilter: ['style', 'class'] });

    // re-measure on scroll/resize
    window.addEventListener('scroll', read, true);
    window.addEventListener('resize', read);

    return () => {
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('scroll', read, true);
      window.removeEventListener('resize', read);
    };
  }, [selected, hostRef, layerId]);

  // Inline style for both outline and controls containers
  const boxStyle = useMemo<React.CSSProperties>(() => ({
    left: frame.x,
    top: frame.y,
    width: frame.w,
    height: frame.h,
    transform: frame.rotation ? `rotate(${frame.rotation}deg)` : undefined,
    ['--invScale' as any]: frame.invScale ?? 1,
    position: 'absolute',
  }), [frame]);

  // Nothing to render if not selected
  if (!selected) return null;

  // ==========================================================================
  // 1) Outline (non-interactive) → #ui-overlay
  // ==========================================================================
  const outline = frameOverlayEl
    ? createPortal(
        <div className={styles.uiFrame} style={boxStyle}>
          <div className={styles.uiFrameOutline} />
        </div>,
        frameOverlayEl
      )
    : null;

  // ==========================================================================
  // 2) Controls (interactive) → #ui-controls
  // ==========================================================================
  const controls = controlsOverlayEl
    ? createPortal(
        <div className={styles.uiFrame} style={boxStyle}>
          {/* TL — Rotate */}
          <div
            className={`${styles.handle} ${styles.tl} ${styles.handleRotate}`}
            onPointerDown={(e) => { e.stopPropagation(); onRotateDown(e); }}
            role="button"
            aria-label="Rotate"
          >
            <img className={styles.handleIcon} src={rotateIcon} alt="Rotate" draggable={false} />
          </div>

          {/* TR — Delete */}
          <div
            className={`${styles.handle} ${styles.tr} ${styles.handleDelete}`}
            onPointerDown={(e) => { e.stopPropagation(); onDelete(); }}
            role="button"
            aria-label="Delete"
          >
            <img className={styles.handleIcon} src={deleteIcon} alt="Delete" draggable={false} />
          </div>

          {/* BR — Scale */}
          <div
            className={`${styles.handle} ${styles.br} ${styles.handleScale}`}
            onPointerDown={(e) => { e.stopPropagation(); onScaleDown(e); }}
            role="button"
            aria-label="Scale"
          >
            <img className={styles.handleIcon} src={scaleIcon} alt="Scale" draggable={false} />
          </div>

          {/* Tools dock: remove-bg (optional) + mirror (optional) */}
          <div
            className={styles.toolsDock}
            style={{
              // keep button sizes stable while zooming
              ['--invScale' as any]: frame.invScale ?? 1,
              // allow wrapping when tight
              maxWidth: Math.max(90, frame.w - 12),
            }}
          >
            {/* Remove Background */}
            {onRemoveBg && (
              <button
                type="button"
                className={styles.bgBubble}
                aria-disabled={removeBgBusy ? 'true' : 'false'}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!removeBgBusy) onRemoveBg();
                }}
                title={removeBgBusy ? 'Removing background…' : 'Remove background'}
              >
                <svg className={styles.bgBubbleIcon} viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16 3l5 5-9 9H7L2 12l9-9h5zM7 17h10"
                        fill="none" stroke="currentColor" strokeWidth="2"
                        strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                {removeBgBusy ? 'Working…' : 'RM BG'}
              </button>
            )}

            {/* Mirror (flip horizontally) */}
            {onMirror && (
              <button
                type="button"
                className={styles.mirrorBubble}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onMirror();
                }}
                title="Flip horizontally"
              >
                <svg className={styles.bgBubbleIcon} viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M7 7l-4 5 4 5M17 7l4 5-4 5M3 12h18"
                    fill="none" stroke="currentColor" strokeWidth="2"
                    strokeLinecap="round" strokeLinejoin="round"
                  />
                </svg>
                Mirror
              </button>
            )}
          </div>
        </div>,
        controlsOverlayEl
      )
    : null;

  // ==========================================================================
  // Render both portals
  // ==========================================================================
  return (
    <>
      {outline}
      {controls}
    </>
  );
}
