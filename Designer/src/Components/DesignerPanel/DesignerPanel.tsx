// DesignerPanel.tsx
// ============================================================================
// Interactive design canvas: renders phone mockup + positioned layers,
// supports drag/drop from sidebar, move/rotate/scale (incl. 2-finger gesture),
// export (preview/print), and optional background removal.
// ============================================================================

import React, { useCallback, useRef, useLayoutEffect, useState } from 'react';
import styles from './DesignerPanel.module.css';

// ============================================================================
// Constants
// ============================================================================
const DRAG_MIME = 'application/x-solyd-asset';

// ============================================================================
// Components & Hooks
// ============================================================================
import { TransformHandles } from './TransformHandles';
import { useLayerTransforms } from './Hooks/UseLayerTransforms';
import { useExporter } from './Hooks/UseExporter';
import { clamp01, distance, angle, layerCenterPx } from './Utils/geom';
import { useRemoveBg } from './Hooks/RemoveBg';

// ============================================================================
// Types
// ============================================================================
export type DropAsset = {
  kind: 'image' | 'nft' | 'text' | 'sticker';
  src: string;
  name?: string;
  textId?: string; // present for text payloads
};

export type PositionedLayer = {
  id: string;
  kind: 'image' | 'nft' | 'text' | 'sticker';
  src: string;
  name?: string;
  leftPct: number;
  topPct: number;
  widthPx?: number;

  mirrorX?: boolean; // persisted
  hidden?: boolean;  // persisted visibility

  scale?: number;    // persisted transform
  rotation?: number; // degrees

  sourceTextId?: string;
};

// ============================================================================
// Component
// ============================================================================
export default function DesignerPanel({
  canvas,
  layers,
  onDropAsset,
  onDropFiles,
  onMoveLayer,
  selectedId,
  onSelect,
  onRemoveLayer,
  registerExporter,
  onReplaceLayerSrc,
  bgColor,
  onTransformChange,
  onMirrorChange,
  // which categories are globally enabled
  kindEnabled,
  // indicates an asset is being dragged from the sidebar
  isDraggingAsset,
}: {
  canvas: React.ReactNode;
  layers: PositionedLayer[];
  onDropAsset: (asset: DropAsset, leftPct: number, topPct: number) => void;
  onDropFiles?: (files: File[], leftPct: number, topPct: number) => void;
  onMoveLayer: (id: string, leftPct: number, topPct: number) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onRemoveLayer: (id: string) => void;

  registerExporter?: (fns: {
    getPrintPng: () => Promise<string>;
    getPreviewPng: () => Promise<string>;
  }) => void;

  onReplaceLayerSrc: (id: string, newSrc: string) => void;
  bgColor?: string;
  onTransformChange?: (id: string, scale: number, rotation: number) => void;
  onMirrorChange?: (id: string, mirrorX: boolean) => void;

  // include text + sticker
  kindEnabled?: { image: boolean; nft: boolean; text: boolean; sticker: boolean };
  isDraggingAsset?: boolean;
}) {
  // ==========================================================================
  // Refs & Local UI state
  // ==========================================================================
  const hostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const [isOver, setIsOver] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  // for outside dimmer / bg fill rectangle
  const [phoneRect, setPhoneRect] = useState<{
    x: number; y: number; width: number; height: number; radius?: number;
  } | null>(null);

  // background remover hook
  const { runBusyRemove } = useRemoveBg();

  // transforms (scale/rotation) store
  const { getXf, setXfFor, xfRef } = useLayerTransforms();

  // ==========================================================================
  // Mirror persisted values into transform store
  // (fixes undo/redo desync for rotation/scale)
  // ==========================================================================
  useLayoutEffect(() => {
    for (const l of layers) {
      const s = Number.isFinite(l.scale as number) ? (l.scale as number) : 1;
      const r = Number.isFinite(l.rotation as number) ? (l.rotation as number) : 0;
      setXfFor(l.id, { scale: s, rotation: r });
    }
  }, [layers, setXfFor, xfRef]);

  // ==========================================================================
  // Visible layers (respect both per-layer hidden and global category toggles)
  // ==========================================================================
  const visibleLayers = (kindEnabled
    ? layers.filter((l) =>
        !l.hidden &&
        (
          (l.kind === 'image'   && (kindEnabled as any).image)   ||
          (l.kind === 'nft'     && (kindEnabled as any).nft)     ||
          (l.kind === 'text'    && (kindEnabled as any).text)    ||
          (l.kind === 'sticker' && (kindEnabled as any).sticker)
        )
      )
    : layers.filter((l) => !l.hidden)
  );

  // ==========================================================================
  // Exporter setup (preview/print exports)
  // ==========================================================================
  useExporter(
    hostRef,
    visibleLayers.map(l => ({
      id: l.id,
      src: l.src,
      leftPct: l.leftPct,
      topPct: l.topPct,
      widthPx: l.widthPx,
      mirrorX: !!l.mirrorX,
    })),
    (id) => xfRef.current[id] ?? { scale: 1, rotation: 0 },
    registerExporter,
    bgColor,
    {
      targetLongEdgePx: 1920,
      cornerRadiusStrategy: { type: 'byLongEdgePx', radiusAtLongEdgePx: 60 },
      // returnDataUrl: true (default)
    }
  );

  // ==========================================================================
  // Measure phone rect for outside dimmer / bg fill
  // ==========================================================================
  useLayoutEffect(() => {
    if (!hostRef.current) return;
    const host = hostRef.current;

    let markerEl: HTMLElement | null = null;
    let roHost: ResizeObserver | null = null;
    let roMarker: ResizeObserver | null = null;

    const compute = () => {
      if (!host) return;
      markerEl =
        (host.querySelector('[data-phone-window]') as HTMLElement | null) ||
        (host.querySelector('[data-export-target="phone"]') as HTMLElement | null);

      const hostBox = host.getBoundingClientRect();

      if (markerEl) {
        const box = markerEl.getBoundingClientRect();
        const cs = getComputedStyle(markerEl);
        const radiusPx = parseFloat(cs.borderRadius || '0') || 0;

        setPhoneRect({
          x: box.left - hostBox.left,
          y: box.top - hostBox.top,
          width: box.width,
          height: box.height,
          radius: radiusPx,
        });
      } else {
        setPhoneRect(null);
      }
    };

    const ensureMarkerObserver = () => {
      const el =
        (host.querySelector('[data-phone-window]') as HTMLElement | null) ||
        (host.querySelector('[data-export-target="phone"]') as HTMLElement | null);

      if (el && el !== markerEl) {
        markerEl = el;
        if (roMarker) roMarker.disconnect();
        roMarker = new ResizeObserver(compute);
        roMarker.observe(markerEl);
      }
    };

    compute();

    roHost = new ResizeObserver(compute);
    roHost.observe(host);

    ensureMarkerObserver();

    const mo = new MutationObserver(() => {
      ensureMarkerObserver();
      compute();
    });
    mo.observe(host, { subtree: true, childList: true, attributes: true });

    const onWinResize = () => compute();
    window.addEventListener('resize', onWinResize);

    return () => {
      window.removeEventListener('resize', onWinResize);
      mo.disconnect();
      if (roHost) roHost.disconnect();
      if (roMarker) roMarker.disconnect();
    };
  }, []);

  // ==========================================================================
  // Drag & Drop from sidebar / files
  // ==========================================================================
  const handleDragOver = useCallback((e: React.DragEvent) => {
    const types = Array.from(e.dataTransfer.types);
    const isOurMime = types.includes(DRAG_MIME);
    const hasFiles  = types.includes('Files');
    if (isOurMime || hasFiles) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!isOver) setIsOver(true);
    }
  }, [isOver]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    if (!hostRef.current) return;
    const rect = hostRef.current.getBoundingClientRect();
    const within = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    if (!within) setIsOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    const types = Array.from(e.dataTransfer.types);
    const isOurMime = types.includes(DRAG_MIME);
    const hasFiles  = types.includes('Files');
    if (!isOurMime && !hasFiles) return;

    e.preventDefault();
    setIsOver(false);

    if (!hostRef.current) return;
    const rect = hostRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const leftPct = clamp01(x / rect.width);
    const topPct  = clamp01(y / rect.height);

    try {
      if (isOurMime) {
        const raw = e.dataTransfer.getData(DRAG_MIME);
        const payload = JSON.parse(raw) as DropAsset;
        if (payload?.src) onDropAsset(payload, leftPct, topPct);
      } else if (hasFiles && onDropFiles) {
        const files = Array.from(e.dataTransfer.files || []);
        onDropFiles(files, leftPct, topPct);
      }
    } catch { /* ignore */ }
  }, [onDropAsset, onDropFiles]);

  // ==========================================================================
  // Drag / Transform (move, scale, rotate, 2-finger gesture)
  // ==========================================================================
  const dragRef = useRef<{
    id: string;
    startLeftPct: number;
    startTopPct: number;
    originX: number;
    originY: number;
    mode: 'move' | 'scale' | 'rotate' | 'gesture';
    startScale?: number;
    startRotation?: number;
    p1?: PointerEvent;
    p2?: PointerEvent;
    startDist?: number;
    startAngle?: number;
  } | null>(null);

  const onLayerPointerDown = useCallback((e: React.PointerEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (!hostRef.current) return;

    onSelect(id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    const current = visibleLayers.find((l) => l.id === id) || layers.find(l => l.id === id);
    const xf0 = getXf(id);

    dragRef.current = {
      id,
      startLeftPct: current ? current.leftPct : 0,
      startTopPct: current ? current.topPct : 0,
      originX: e.clientX,
      originY: e.clientY,
      mode: 'move',
      startScale: xf0.scale,
      startRotation: xf0.rotation,
    };
  }, [visibleLayers, layers, onSelect, getXf]);

  const onLayerPointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragRef.current || !hostRef.current) return;

    const ref = dragRef.current;
    const rect = hostRef.current.getBoundingClientRect();

    if (ref.mode === 'gesture') {
      if (ref.p1 && ref.p1.pointerId === e.pointerId) ref.p1 = (e.nativeEvent as unknown as PointerEvent);
      if (ref.p2 && ref.p2.pointerId === e.pointerId) ref.p2 = (e.nativeEvent as unknown as PointerEvent);
      if (ref.p1 && ref.p2 && ref.startDist && ref.startAngle != null && ref.startScale != null && ref.startRotation != null) {
        const dist = distance(ref.p1, ref.p2);
        const angleNow = angle(ref.p1, ref.p2);
        const scaleDelta = dist / ref.startDist;
        const newScale = Math.min(4, Math.max(0.2, ref.startScale * scaleDelta));
        const newRot   = ((ref.startRotation + (angleNow - ref.startAngle)) % 360 + 360) % 360;
        setXfFor(ref.id, { scale: newScale, rotation: newRot });
        onTransformChange?.(ref.id, newScale, newRot);
      }
      return;
    }

    if (ref.mode === 'move') {
      const dx = (e.clientX - ref.originX) / rect.width;
      const dy = (e.clientY - ref.originY) / rect.height;
      onMoveLayer(ref.id, clamp01(ref.startLeftPct + dx), clamp01(ref.startTopPct + dy));
      return;
    }

    if (ref.mode === 'scale' && ref.startScale != null) {
      const dx = (e.clientX - ref.originX);
      const dy = (e.clientY - ref.originY);
      const factor = 1 + (dx + dy) / 240;
      const newScale = Math.min(4, Math.max(0.2, ref.startScale * factor));
      setXfFor(ref.id, { scale: newScale });
      const curRot = getXf(ref.id).rotation;
      onTransformChange?.(ref.id, newScale, curRot);
      return;
    }

    if (ref.mode === 'rotate' && ref.startRotation != null) {
      const center = layerCenterPx(hostRef.current, ref.startLeftPct, ref.startTopPct);
      const ang = (Math.atan2(e.clientY - center.y, e.clientX - center.x) * 180) / Math.PI;
      const startAng = (Math.atan2(ref.originY - center.y, ref.originX - center.x) * 180) / Math.PI;
      const newRot = ((ref.startRotation + (ang - startAng)) % 360 + 360) % 360;
      setXfFor(ref.id, { rotation: newRot });
      const curScale = getXf(ref.id).scale;
      onTransformChange?.(ref.id, curScale, newRot);
      return;
    }
  }, [onMoveLayer, setXfFor, getXf, onTransformChange]);

  const onLayerPointerUp = useCallback((e: React.PointerEvent) => {
    const ref = dragRef.current;
    if (!ref) return;

    // If we were in 2-finger gesture mode and one finger left, fallback to move
    if (ref.mode === 'gesture') {
      if (ref.p1 && ref.p1.pointerId === e.pointerId) {
        ref.p1 = ref.p2;
        ref.p2 = undefined;
      } else if (ref.p2 && ref.p2.pointerId === e.pointerId) {
        ref.p2 = undefined;
      }

      if (ref.p1 && !ref.p2) {
        ref.mode = 'move';
        ref.originX = ref.p1.clientX;
        ref.originY = ref.p1.clientY;
        return;
      }
    }

    // otherwise we're done
    dragRef.current = null;
  }, []);

  const onLayerWheel = useCallback(
    (e: React.WheelEvent, id: string) => {
      if (id !== selectedId) return;

      // no preventDefault() — avoids passive listener warning
      const cur = getXf(id);
      const next = Math.min(4, Math.max(0.2, cur.scale * Math.exp(-e.deltaY / 1000)));

      setXfFor(id, { scale: next });
      onTransformChange?.(id, next, cur.rotation);

      // ask App to finalize this gesture soon (wheel has no pointerup)
      window.dispatchEvent(new CustomEvent('solyd:xf-finalize'));
    },
    [selectedId, getXf, setXfFor, onTransformChange]
  );

  const onScaleHandleDown = useCallback((e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const xf0 = getXf(id);
    const current = visibleLayers.find(l => l.id === id) || layers.find(l => l.id === id)!;
    dragRef.current = {
      id,
      startLeftPct: current.leftPct,
      startTopPct: current.topPct,
      originX: e.clientX,
      originY: e.clientY,
      mode: 'scale',
      startScale: xf0.scale,
    };
  }, [visibleLayers, layers, getXf]);

  const onRotateHandleDown = useCallback((e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const xf0 = getXf(id);
    const current = visibleLayers.find(l => l.id === id) || layers.find(l => l.id === id)!;
    dragRef.current = {
      id,
      startLeftPct: current.leftPct,
      startTopPct: current.topPct,
      originX: e.clientX,
      originY: e.clientY,
      mode: 'rotate',
      startRotation: xf0.rotation,
    };
  }, [visibleLayers, layers, getXf]);

  const onLayerPointerDownCapture = useCallback((e: React.PointerEvent, id: string) => {
    if (!dragRef.current || dragRef.current.id !== id) return;
    const ref = dragRef.current;
    const evt = e.nativeEvent as unknown as PointerEvent;

    // capture this pointer too so we keep getting its move events
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    if (!ref.p1) {
      ref.p1 = evt;
    } else if (!ref.p2 && evt.pointerId !== ref.p1.pointerId) {
      ref.p2 = evt;
      ref.mode = 'gesture';

      const xf0 = getXf(id);
      ref.startScale    = xf0.scale;
      ref.startRotation = xf0.rotation;
      ref.startDist     = distance(ref.p1, ref.p2);
      ref.startAngle    = angle(ref.p1, ref.p2);
    }
  }, [getXf]);

  // ==========================================================================
  // Render
  // ==========================================================================
  return (
    <div
      ref={hostRef}
      className={styles.host}
      id="designer-host"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onPointerDown={() => onSelect(null)}
    >
      {/* ===================== Main Canvas ===================== */}
      <div className={styles.canvas}>{canvas}</div>

      {/* Solid background inside phone window */}
      {phoneRect && bgColor && (
        <div
          className={styles.bgFill}
          style={{
            left: phoneRect.x,
            top: phoneRect.y,
            width: phoneRect.width,
            height: phoneRect.height,
            borderRadius: phoneRect.radius ?? 16,
            background: bgColor,
          }}
          data-export-target="phone-bg"
        />
      )}

      {/* ===================== Layers (only visible ones) ===================== */}
      <div className={styles.layers}>
        {visibleLayers.map((l) => {
          const selected = l.id === selectedId;
          const xf = xfRef.current[l.id] ?? { scale: l.scale ?? 1, rotation: l.rotation ?? 0 };
          const transform = `translate(-50%, -50%) rotate(${xf.rotation}deg) scale(${xf.scale})`;

          return (
            <div
              key={l.id}
              className={`${styles.layer} ${selected ? 'layer-selected' : ''}`}
              style={{ left: `${l.leftPct * 100}%`, top: `${l.topPct * 100}%`, transform }}
              role="button"
              tabIndex={0}
              onPointerDown={(e) => onLayerPointerDown(e, l.id)}
              onPointerMove={onLayerPointerMove}
              onPointerUp={onLayerPointerUp}
              onDoubleClick={(e) => { e.stopPropagation(); onSelect(l.id); }}
              onWheel={(e) => onLayerWheel(e, l.id)}
              onPointerDownCapture={(e) => onLayerPointerDownCapture(e, l.id)}
              data-layer-id={l.id}
            >
              <div className={styles.box} style={{ ['--invScale' as any]: 1 / (xf.scale || 1) }} data-layer-box>
                <div
                  className={styles.flipWrap}
                  style={{ transform: l.mirrorX ? 'scaleX(-1)' : 'scaleX(1)' }}
                >
                  <img
                    className={styles.layerImg}
                    src={l.src}
                    alt={l.name || l.kind}
                    draggable={false}
                    style={l.widthPx ? { width: l.widthPx } : undefined}
                  />
                </div>
              </div>

              <TransformHandles
                hostRef={hostRef}
                layerId={l.id}
                selected={selected}
                onRotateDown={(e) => onRotateHandleDown(e, l.id)}
                onScaleDown={(e) => onScaleHandleDown(e, l.id)}
                onDelete={() => onRemoveLayer(l.id)}
                // Disable remove-bg for text & sticker; otherwise run remover
                onRemoveBg={
                  l.kind === 'text' || l.kind === 'sticker'
                    ? undefined
                    : async () => {
                        if (removingId) return;
                        try {
                          setRemovingId(l.id);
                          const outUrl = await runBusyRemove(l.src);
                          if (outUrl) onReplaceLayerSrc(l.id, outUrl);
                        } catch (err) {
                          console.error('Remove BG failed:', err);
                        } finally {
                          setRemovingId(null);
                        }
                      }
                }
                removeBgBusy={removingId === l.id}
                onMirror={() => onMirrorChange?.(l.id, !l.mirrorX)}
              />
            </div>
          );
        })}
      </div>

      {/* ===================== SVG Dimmer (outside phone cutout) ===================== */}
      {phoneRect && (
        <svg
          className={styles.outsideDimmer}
          aria-hidden="true"
          width="100%"
          height="100%"
          viewBox={`0 0 ${Math.max(1, (hostRef.current?.clientWidth || 1))} ${Math.max(1, (hostRef.current?.clientHeight || 1))}`}
          preserveAspectRatio="none"
        >
          <defs>
            <mask id="phone-hole-mask">
              <rect x="0" y="0" width="100%" height="100%" fill="white" />
              <rect
                x={phoneRect.x}
                y={phoneRect.y}
                width={phoneRect.width}
                height={phoneRect.height}
                rx={phoneRect.radius ?? 16}
                ry={phoneRect.radius ?? 16}
                fill="black"
              />
            </mask>
          </defs>
          <rect x="0" y="0" width="100%" height="100%" fill="rgba(0,0,0,0.85)" mask="url(#phone-hole-mask)" />
        </svg>
      )}

      {/* Overlays */}
      <div className={styles.chromeOverlay} id="chrome-overlay" />
      <div className={styles.uiOverlay} id="ui-overlay" ref={overlayRef} />
      <div className={styles.uiControlsOverlay} id="ui-controls" />

      {/* ===================== Drop hint overlay ===================== */}
      {(isDraggingAsset || isOver) && (
        <div
          className={`${styles.dropHint} ${styles.visible} ${isOver ? styles.active : ''}`}
          aria-hidden="true"
        >
          <div className={styles.dropInner}>
            <span className={styles.dropText}>Drop image here</span>
          </div>
        </div>
      )}
    </div>
  );
}
