// App.tsx
// ============================================================================
// Solyd Customizer — App Shell
// ============================================================================

import { useCallback, useMemo, useState, useEffect, useRef } from 'react';

// ============================================================================
// Components
// ============================================================================
import Accordion from './Components/Accordion/Accordion';
import DesignerPanel from './Components/DesignerPanel/DesignerPanel';
import type { DropAsset, PositionedLayer } from './Components/DesignerPanel/DesignerPanel';
import PhoneMockup from './Components/PhoneMockup/PhoneMockup';
import WalletStep from './Components/WalletStep/WalletStep';
import ImageUploader from './Components/Image/ImageUploader';
import ColorPicker from './Components/ColorPicker/ColorPicker';
import PhoneModel from './Components/PhoneModel/PhoneModel';
import PreviewDesign from './Components/Preview/PreviewDesign';
import PopUp from './Components/PopUp/PopUp';
import TextPanel from './Components/TextPanel/TextPanel';
import StickerPanel from './Components/StickerPanel/StickerPanel';
import Welcome from './Components/Welcome/Welcome';
import Tutorial from './Components/Tutorial/Tutorial';

// ============================================================================
// Assets & Styles
// ============================================================================
import headerIcon from './assets/icons/header_icon.png';
import fullLogo from './assets/icons/Full_Logo.svg';
import eyeOpen from './assets/icons/eye_open.png';
import eyeCrossed from './assets/icons/eye_crossed.png';
import trash from './assets/icons/trash.svg';
import backIcon from './assets/icons/back.png';
import './App.css';

// ============================================================================
// Persistence Keys & Constants
// ============================================================================
const OPEN_STATE_KEY = 'solyd:ui:open:v1';
const ACTIVE_STATE_KEY = 'solyd:ui:active:v1';
const BG_COLOR_KEY = 'solyd:ui:bgcolor:v1';
const LAYERS_STORAGE_KEY = 'solyd:designer:layers:v1';

const DRAG_MIME = 'application/x-solyd-asset';  // internal DnD payload
const HISTORY_LIMIT = 50;                        // max undo/redo entries
const IMAGES_LS_KEY = 'solyd:uploader:images:v1';

// ============================================================================
// Types
// ============================================================================
export type DragAssetPayload = {
  kind: 'image' | 'nft' | 'text' | 'sticker';
  src: string;
  name?: string;
};

type LayerTransformSnapshot = {
  layerId: string;
  before: Partial<PositionedLayer>;
  after: Partial<PositionedLayer>;
};

// ============================================================================
// Component
// ============================================================================
export default function App() {
  // ==========================================================================
  // Layout
  // ==========================================================================
  const SIDEBAR_WIDTH = 'clamp(420px, 30vw, 600px)';

  // ==========================================================================
  // High-level UI State
  // ==========================================================================
  const [panelView, setPanelView] = useState<'settings' | 'layers'>('settings');
  const [showTutorial, setShowTutorial] = useState(false);
  const [showWelcome, setShowWelcome] = useState(() => !localStorage.getItem('solyd:welcome:dismissed'));
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Sidebar accordions open state (persisted)
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(OPEN_STATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) || {};
        return {
          model:   !!parsed.model,
          wallet:  !!parsed.wallet,
          upload:  !!parsed.upload,
          bgcolor: !!parsed.bgcolor,
          sticker: !!parsed.sticker,
          text:    !!parsed.text,
        };
      }
    } catch {}
    return { model: false, wallet: false, upload: false, bgcolor: false, sticker: false, text: false };
  });

  // Category toggles (persisted): globally enable/disable layer kinds
  const [active, setActive] = useState<Record<'wallet' | 'upload' | 'text' | 'sticker', boolean>>(() => {
    try {
      const raw = localStorage.getItem(ACTIVE_STATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) || {};
        return {
          wallet:  !!parsed.wallet,
          upload:  !!parsed.upload,
          text:    !!parsed.text,
          sticker: !!parsed.sticker,
        };
      }
    } catch {}
    return { wallet: false, upload: false, text: false, sticker: false };
  });

  // Background color (persisted)
  const [bgColor, setBgColor] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(BG_COLOR_KEY);
      if (saved === 'transparent') return 'transparent';
      return saved && /^#[0-9a-fA-F]{6}$/.test(saved) ? saved : 'transparent';
    } catch {
      return 'transparent';
    }
  });

  // Wallet addresses (NFT step)
  const [addresses, setAddresses] = useState<string[]>([]);

  // Dragging from sidebar → canvas indicator
  const [draggingAsset, setDraggingAsset] = useState(false);

  // ==========================================================================
  // Layers & Selection (persisted)
  // ==========================================================================
  const [layers, setLayers] = useState<PositionedLayer[]>(() => {
    try {
      const raw = localStorage.getItem(LAYERS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];

      return parsed
        .filter((l: any) => l && typeof l === 'object' && typeof l.src === 'string')
        .map((l: any) => {
          const allowedKinds = ['image', 'nft', 'text', 'sticker'];
          const kind = allowedKinds.includes(l.kind) ? l.kind : 'image';

          return {
            id: typeof l.id === 'string' ? l.id : String(Date.now() + Math.random()),
            kind,
            src: l.src,
            name: typeof l.name === 'string' ? l.name : undefined,
            leftPct: Number.isFinite(l.leftPct) ? Math.max(0, Math.min(1, l.leftPct)) : 0.5,
            topPct: Number.isFinite(l.topPct) ? Math.max(0, Math.min(1, l.topPct)) : 0.5,
            widthPx: Number.isFinite(l.widthPx) ? l.widthPx : undefined,
            mirrorX: !!l.mirrorX,
            hidden: !!l.hidden,
            scale: Number.isFinite(l.scale) ? l.scale : 1,
            rotation: Number.isFinite(l.rotation) ? l.rotation : 0,
            sourceTextId: typeof l.sourceTextId === 'string' ? l.sourceTextId : undefined,
          } as PositionedLayer;
        });
    } catch {
      return [];
    }
  });

  // Selection
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);

  // Keep ref in sync for gesture handlers
  const layersRef = useRef<PositionedLayer[]>(layers);
  useEffect(() => { layersRef.current = layers; }, [layers]);

  // ==========================================================================
  // Undo / Redo (per-layer diff)
  // ==========================================================================
  const [, setUndoStack] = useState<LayerTransformSnapshot[]>([]);
  const [, setRedoStack] = useState<LayerTransformSnapshot[]>([]);

  const undoOnce = useCallback(() => {
    setUndoStack(prevUndo => {
      if (prevUndo.length === 0) return prevUndo;
      const action = prevUndo[prevUndo.length - 1];
      const remainingUndo = prevUndo.slice(0, -1);

      setLayers(cur => {
        const next = cur.map(l => (l.id === action.layerId ? { ...l, ...action.before } : l));
        layersRef.current = next.map(l => ({ ...l }));
        return next;
      });

      setRedoStack(prevRedo => {
        const merged = [...prevRedo, action];
        return merged.length > HISTORY_LIMIT ? merged.slice(merged.length - HISTORY_LIMIT) : merged;
      });

      return remainingUndo;
    });
  }, [setLayers]);

  const redoOnce = useCallback(() => {
    setRedoStack(prevRedo => {
      if (prevRedo.length === 0) return prevRedo;
      const action = prevRedo[prevRedo.length - 1];
      const remainingRedo = prevRedo.slice(0, -1);

      setLayers(cur => {
        const next = cur.map(l => (l.id === action.layerId ? { ...l, ...action.after } : l));
        layersRef.current = next.map(l => ({ ...l }));
        return next;
      });

      setUndoStack(prevUndo => {
        const merged = [...prevUndo, action];
        return merged.length > HISTORY_LIMIT ? merged.slice(merged.length - HISTORY_LIMIT) : merged;
      });

      return remainingRedo;
    });
  }, [setLayers]);

  // Global undo/redo shortcuts (outside inputs)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inEditable =
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName));
      if (inEditable) return;

      const key = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && key === 'z') {
        e.preventDefault();
        undoOnce();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && ((e.shiftKey && key === 'z') || key === 'y')) {
        e.preventDefault();
        redoOnce();
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undoOnce, redoOnce]);

  // ==========================================================================
  // Persistence Side-effects
  // ==========================================================================
  useEffect(() => {
    try { localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(layers)); } catch {}
  }, [layers]);

  useEffect(() => {
    try { localStorage.setItem(OPEN_STATE_KEY, JSON.stringify(open)); } catch {}
  }, [open]);

  useEffect(() => {
    try { localStorage.setItem(ACTIVE_STATE_KEY, JSON.stringify(active)); } catch {}
  }, [active]);

  useEffect(() => {
    try { localStorage.setItem(BG_COLOR_KEY, bgColor); } catch {}
  }, [bgColor]);

  // ==========================================================================
  // Image Library Helpers (for ImageUploader sync)
  // ==========================================================================
  const filesToDataUrls = (files: File[]) =>
    Promise.all(
      files.map(
        (f) =>
          new Promise<string>((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result || ''));
            r.onerror = () => reject(r.error);
            r.readAsDataURL(f);
          })
      )
    ).then((urls) => urls.filter((u) => /^data:image\//i.test(u)));

  function pushUniqueImagesToLibrary(urls: string[]) {
    try {
      const raw = localStorage.getItem(IMAGES_LS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      const arr: any[] = Array.isArray(parsed) ? parsed : [];
      const set = new Set<string>(arr.filter((x: any) => typeof x === 'string'));
      let changed = false;

      for (const u of urls) {
        if (!set.has(u)) {
          set.add(u);
          changed = true;
        }
      }

      if (changed) {
        const out = Array.from(set);
        localStorage.setItem(IMAGES_LS_KEY, JSON.stringify(out));
        window.dispatchEvent(new CustomEvent('solyd:images-sync'));
      }
    } catch {
      /* ignore */
    }
  }

  // ==========================================================================
  // Gesture / Transform Bookkeeping
  // ==========================================================================
  const isTransformingRef = useRef(false); // scaling/rotating in progress
  const isMovingRef       = useRef(false); // dragging (position) in progress

  const lastTransformRef = useRef<{ id: string; scale: number; rotation: number } | null>(null);
  const lastMoveRef      = useRef<{ id: string; leftPct: number; topPct: number } | null>(null);

  const wheelCommitTimer = useRef<number | null>(null);
  const activeGestureLayerIdRef = useRef<string | null>(null);
  const gestureStartStateRef = useRef<Partial<PositionedLayer> | null>(null);

  // ==========================================================================
  // Helpers to mutate layers with history (non-gesture)
  // ==========================================================================
  const updateLayers = useCallback(
    (updater: ((prev: PositionedLayer[]) => PositionedLayer[]) | PositionedLayer[]) => {
      setLayers(prev => {
        const prevSnapshot = prev.map(l => ({ ...l }));
        const next =
          typeof updater === 'function'
            ? (updater as (p: PositionedLayer[]) => PositionedLayer[])(prev)
            : updater;

        const newUndoActions: LayerTransformSnapshot[] = [];
        next.forEach((layerAfter) => {
          const layerBefore = prevSnapshot.find(l => l.id === layerAfter.id);
          if (!layerBefore) return;

          const beforePartial: Partial<PositionedLayer> = {};
          const afterPartial: Partial<PositionedLayer> = {};

          const keys: (keyof PositionedLayer)[] = [
            'leftPct','topPct','scale','rotation','mirrorX','hidden','src',
          ];

          let changed = false;
          for (const k of keys) {
            if (layerBefore[k] !== layerAfter[k]) {
              (beforePartial as any)[k] = layerBefore[k];
              (afterPartial  as any)[k] = layerAfter[k];
              changed = true;
            }
          }

          if (changed) {
            newUndoActions.push({ layerId: layerAfter.id, before: beforePartial, after: afterPartial });
          }
        });

        if (newUndoActions.length > 0) {
          setUndoStack(prevUndo => {
            const merged = [...prevUndo, ...newUndoActions];
            return merged.length > HISTORY_LIMIT ? merged.slice(merged.length - HISTORY_LIMIT) : merged;
          });
          setRedoStack([]); // invalidate redo on new change
        }

        layersRef.current = next.map(l => ({ ...l }));
        return next;
      });
    },
    [],
  );

  // ==========================================================================
  // Gesture Finalization (pointerup/touchend/wheel timeout)
  // ==========================================================================
  useEffect(() => {
    const finalizeGesture = () => {
      let changedLayerId: string | null = null;
      let afterState: Partial<PositionedLayer> | null = null;

      setLayers(prev => {
        let working = prev;

        if (isTransformingRef.current && lastTransformRef.current) {
          const { id, scale, rotation } = lastTransformRef.current;
          working = working.map(l => (l.id === id ? { ...l, scale, rotation } : l));
          changedLayerId = id;
        }

        if (isMovingRef.current && lastMoveRef.current) {
          const { id, leftPct, topPct } = lastMoveRef.current;
          working = working.map(l => (l.id === id ? { ...l, leftPct, topPct } : l));
          changedLayerId = id;
        }

        if (changedLayerId) {
          const layerNow = working.find(l => l.id === changedLayerId);
          if (layerNow) {
            afterState = {
              leftPct: layerNow.leftPct,
              topPct: layerNow.topPct,
              scale: layerNow.scale,
              rotation: layerNow.rotation,
              mirrorX: layerNow.mirrorX,
              hidden: layerNow.hidden,
              src: layerNow.src,
            };
          }
        }

        layersRef.current = working.map(l => ({ ...l }));
        return working;
      });

      if (changedLayerId && gestureStartStateRef.current && afterState) {
        const before: Partial<PositionedLayer> = gestureStartStateRef.current;
        const after:  Partial<PositionedLayer> = afterState;

        const actuallyChanged =
          before.leftPct   !== after.leftPct ||
          before.topPct    !== after.topPct ||
          before.scale     !== after.scale ||
          before.rotation  !== after.rotation ||
          before.mirrorX   !== after.mirrorX ||
          before.hidden    !== after.hidden ||
          before.src       !== after.src;

        if (actuallyChanged) {
          setUndoStack(prevUndo => {
            const merged = [...prevUndo, { layerId: changedLayerId!, before, after }];
            return merged.length > HISTORY_LIMIT ? merged.slice(merged.length - HISTORY_LIMIT) : merged;
          });
          setRedoStack([]); // new gesture kills redo
        }
      }

      if (wheelCommitTimer.current) {
        window.clearTimeout(wheelCommitTimer.current);
        wheelCommitTimer.current = null;
      }
      isTransformingRef.current = false;
      isMovingRef.current = false;
      lastTransformRef.current = null;
      lastMoveRef.current = null;
      activeGestureLayerIdRef.current = null;
      gestureStartStateRef.current = null;
    };

    const ups = ['pointerup', 'mouseup', 'touchend', 'touchcancel'];
    ups.forEach((ev) => window.addEventListener(ev, finalizeGesture, { passive: true }));
    window.addEventListener('solyd:xf-finalize', finalizeGesture as EventListener);

    return () => {
      ups.forEach((ev) => window.removeEventListener(ev, finalizeGesture));
      window.removeEventListener('solyd:xf-finalize', finalizeGesture as EventListener);
    };
  }, []);

  // ==========================================================================
  // Live Text Layer Sync (from TextPanel)
  // ==========================================================================
  useEffect(() => {
    const onTextUpdated = (e: Event) => {
      const { textId, png } = (e as CustomEvent).detail || {};
      if (!textId || !png) return;
      // Visually update text-derived layers but don't create undo entries.
      setLayers(prev => {
        const next = prev.map(l => (l.kind === 'text' && l.sourceTextId === textId ? { ...l, src: png } : l));
        layersRef.current = next.map(l => ({ ...l }));
        return next;
      });
    };

    window.addEventListener('solyd:text-updated', onTextUpdated as EventListener);
    return () => window.removeEventListener('solyd:text-updated', onTextUpdated as EventListener);
  }, []);

  useEffect(() => {
    const onTextDeleted = (e: Event) => {
      const { textId } = (e as CustomEvent).detail || {};
      if (!textId) return;
      updateLayers(prev => prev.filter(l => l.sourceTextId !== textId));
    };

    window.addEventListener('solyd:text-deleted', onTextDeleted as EventListener);
    return () => window.removeEventListener('solyd:text-deleted', onTextDeleted as EventListener);
  }, [updateLayers]);

  // ==========================================================================
  // Continuous Transform Updates (drag / scale / rotate)
  // ==========================================================================
  const updateLayerTransform = useCallback((id: string, scale: number, rotation: number) => {
    if (!isTransformingRef.current) {
      isTransformingRef.current = true;
      activeGestureLayerIdRef.current = id;

      const startLayer = layersRef.current.find(l => l.id === id);
      if (startLayer) {
        gestureStartStateRef.current = {
          scale: startLayer.scale, rotation: startLayer.rotation,
          leftPct: startLayer.leftPct, topPct: startLayer.topPct,
          mirrorX: startLayer.mirrorX, hidden: startLayer.hidden, src: startLayer.src,
        };
      }
      setRedoStack([]); // new gesture nukes redo
    }

    lastTransformRef.current = { id, scale, rotation };

    setLayers(prev => {
      const next = prev.map(l => (l.id === id ? { ...l, scale, rotation } : l));
      layersRef.current = next.map(l => ({ ...l }));
      return next;
    });

    if (wheelCommitTimer.current) clearTimeout(wheelCommitTimer.current);
    wheelCommitTimer.current = window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('solyd:xf-finalize'));
    }, 180);
  }, []);

  // Move (position drag)
  const moveLayer = useCallback((id: string, leftPct: number, topPct: number) => {
    if (!isMovingRef.current) {
      isMovingRef.current = true;
      activeGestureLayerIdRef.current = id;

      const startLayer = layersRef.current.find(l => l.id === id);
      if (startLayer) {
        gestureStartStateRef.current = {
          leftPct: startLayer.leftPct, topPct: startLayer.topPct,
          scale: startLayer.scale, rotation: startLayer.rotation,
          mirrorX: startLayer.mirrorX, hidden: startLayer.hidden, src: startLayer.src,
        };
      }
      setRedoStack([]); // new gesture nukes redo
    }

    lastMoveRef.current = { id, leftPct, topPct };

    setLayers(prev => {
      const next = prev.map(l => (l.id === id ? { ...l, leftPct, topPct } : l));
      layersRef.current = next.map(l => ({ ...l }));
      return next;
    });
  }, []);

  // Mirror toggle
  const updateLayerMirror = useCallback((id: string, mirrorX: boolean) => {
    if (isTransformingRef.current || isMovingRef.current) {
      setLayers(prev => {
        const next = prev.map(l => (l.id === id ? { ...l, mirrorX } : l));
        layersRef.current = next.map(l => ({ ...l }));
        return next;
      });
      return;
    }

    updateLayers(prev => prev.map(l => (l.id === id ? { ...l, mirrorX } : l)));
  }, [updateLayers]);

  // ==========================================================================
  // Add / Remove / Reorder Layers
  // ==========================================================================
  const addLayer = useCallback((
    kind: 'image' | 'nft' | 'text' | 'sticker',
    src: string,
    name?: string,
    leftPct?: number,
    topPct?: number,
    sourceTextId?: string,
  ) => {
    // auto-enable/open relevant section for UX
    if (kind === 'image') { setActive((p) => ({ ...p, upload: true }));  setOpen((p) => ({ ...p, upload: true })); }
    else if (kind === 'nft') { setActive((p) => ({ ...p, wallet: true })); setOpen((p) => ({ ...p, wallet: true })); }
    else if (kind === 'sticker') { setActive((p) => ({ ...p, sticker: true })); setOpen((p) => ({ ...p, sticker: true })); }
    else { setActive((p) => ({ ...p, text: true })); setOpen((p) => ({ ...p, text: true })); }

    const lp = typeof leftPct === 'number' ? leftPct : 0.5;
    const tp = typeof topPct === 'number' ? topPct : 0.5;
    const id =
      (crypto as any).randomUUID ? (crypto as any).randomUUID() : String(Date.now() + Math.random());

    const newLayer: PositionedLayer = {
      id, kind, src, name,
      leftPct: Math.min(1, Math.max(0, lp)),
      topPct: Math.min(1, Math.max(0, tp)),
      scale: 1, rotation: 0, mirrorX: false, hidden: false, sourceTextId,
    };

    // Add (creation not currently undoable)
    setLayers(prev => {
      const next = [...prev, newLayer];
      layersRef.current = next.map(l => ({ ...l }));
      return next;
    });

    setSelectedLayerId(id);

    // reset gesture flags to ensure clean "before" on first drag/transform
    isMovingRef.current = false;
    isTransformingRef.current = false;
    activeGestureLayerIdRef.current = null;
    gestureStartStateRef.current = null;
    lastMoveRef.current = null;
    lastTransformRef.current = null;
    if (wheelCommitTimer.current) { clearTimeout(wheelCommitTimer.current); wheelCommitTimer.current = null; }
  }, [setActive, setOpen]);

  const removeLayer = useCallback((id: string) => {
    updateLayers(prev => prev.filter(l => l.id !== id));
    setSelectedLayerId(sel => (sel === id ? null : sel));
  }, [updateLayers]);

  const [dragRowIndex, setDragRowIndex] = useState<number | null>(null);

  const moveLayerUp = (id: string) => {
    updateLayers(prev => {
      const idx = prev.findIndex(l => l.id === id);
      if (idx <= 0) return prev;
      const a = [...prev];
      [a[idx - 1], a[idx]] = [a[idx], a[idx - 1]];
      return a;
    });
  };

  const moveLayerDown = (id: string) => {
    updateLayers(prev => {
      const idx = prev.findIndex(l => l.id === id);
      if (idx < 0 || idx >= prev.length - 1) return prev;
      const a = [...prev];
      [a[idx], a[idx + 1]] = [a[idx + 1], a[idx]];
      return a;
    });
  };

  const moveLayerRow = (fromIdx: number, toIdx: number) => {
    updateLayers(prev => {
      const a = [...prev];
      if (fromIdx < 0 || fromIdx >= a.length) return prev;
      if (toIdx < 0 || toIdx >= a.length) return prev;
      const [item] = a.splice(fromIdx, 1);
      a.splice(toIdx, 0, item);
      return a;
    });
  };

  // ==========================================================================
  // Drag Payload Helpers (sidebar tiles → DnD)
  // ==========================================================================
  const makeDragProps = useCallback((asset: DragAssetPayload) => {
    return {
      draggable: true as const,
      onDragStart: (e: React.DragEvent) => {
        e.dataTransfer.setData(DRAG_MIME, JSON.stringify(asset));
        e.dataTransfer.effectAllowed = 'copy';

        if (asset.kind === 'image') { setActive(prev => ({ ...prev, upload: true })); setOpen(prev => ({ ...prev, upload: true })); }
        else if (asset.kind === 'nft') { setActive(prev => ({ ...prev, wallet: true })); setOpen(prev => ({ ...prev, wallet: true })); }
        else if (asset.kind === 'sticker') { setActive(prev => ({ ...prev, sticker: true })); setOpen(prev => ({ ...prev, sticker: true })); }
        else { setActive(prev => ({ ...prev, text: true })); setOpen(prev => ({ ...prev, text: true })); }

        setDraggingAsset(true);
      },
      onDragEnd: () => setDraggingAsset(false),
    };
  }, []);

  // ==========================================================================
  // Canvas Drop Handlers
  // ==========================================================================
  const handlePanelDrop = useCallback((asset: DropAsset, leftPct: number, topPct: number) => {
    addLayer(asset.kind, asset.src, asset.name, leftPct, topPct, (asset as any).textId);
  }, [addLayer]);

  const handlePanelFileDrop = useCallback(async (files: File[], leftPct?: number, topPct?: number) => {
    const urls = await filesToDataUrls(files);
    if (urls.length === 0) return;

    pushUniqueImagesToLibrary(urls);

    const lp = typeof leftPct === 'number' ? leftPct : 0.5;
    const tp = typeof topPct === 'number' ? topPct : 0.5;
    for (const u of urls) addLayer('image', u, 'Image', lp, tp);
  }, [addLayer]);

  // ==========================================================================
  // Export / Preview
  // ==========================================================================
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null); // UI with bg
  const [printDataUrl, setPrintDataUrl] = useState<string | null>(null);     // production PNG (alpha)

  const [exporters, setExporters] = useState<null | {
    getPreviewPng: () => Promise<string>;
    getPrintPng: () => Promise<string>;
  }>(null);

  const registerExporterCb = useCallback((fns: {
    getPreviewPng: () => Promise<string>;
    getPrintPng: () => Promise<string>;
  }) => { setExporters(fns); }, []);

  const replaceLayerSrc = useCallback((id: string, newSrc: string) => {
    updateLayers(prev => prev.map(l => (l.id === id ? { ...l, src: newSrc } : l)));
  }, [updateLayers]);

  // ==========================================================================
  // Visibility Helpers (category gating + per-layer hidden)
  // ==========================================================================
  const isKindEnabled = useMemo(() => ({
    image:   !!active.upload,
    nft:     !!active.wallet,
    text:    !!active.text,
    sticker: !!active.sticker,
  }), [active]);

  const isLayerEffectivelyHidden = useCallback((l: PositionedLayer) => {
    if (l.hidden) return true;
    if (l.kind === 'image'   && !isKindEnabled.image)   return true;
    if (l.kind === 'nft'     && !isKindEnabled.nft)     return true;
    if (l.kind === 'text'    && !isKindEnabled.text)    return true;
    if (l.kind === 'sticker' && !isKindEnabled.sticker) return true;
    return false;
  }, [isKindEnabled]);

  const toggleLayerEye = useCallback((id: string) => {
    const target = layers.find((ly) => ly.id === id);
    if (!target) return;

    if (
      (target.kind === 'image'   && !isKindEnabled.image)   ||
      (target.kind === 'nft'     && !isKindEnabled.nft)     ||
      (target.kind === 'text'    && !isKindEnabled.text)    ||
      (target.kind === 'sticker' && !isKindEnabled.sticker)
    ) {
      if (target.kind === 'image') { setActive((p) => ({ ...p, upload: true }));  setOpen((p) => ({ ...p, upload: true })); }
      else if (target.kind === 'nft') { setActive((p) => ({ ...p, wallet: true })); setOpen((p) => ({ ...p, wallet: true })); }
      else if (target.kind === 'sticker') { setActive((p) => ({ ...p, sticker: true })); setOpen((p) => ({ ...p, sticker: true })); }
      else { setActive((p) => ({ ...p, text: true })); setOpen((p) => ({ ...p, text: true })); }
      return;
    }

    updateLayers(prev => prev.map(l => (l.id === id ? { ...l, hidden: !l.hidden } : l)));
  }, [layers, isKindEnabled, setActive, setOpen, updateLayers]);

  // ==========================================================================
  // Steps (Sidebar Accordions)
  // ==========================================================================
  const steps = useMemo(() => [
    {
      id: 'model',
      title: 'Phone Model',
      showSwitch: false,
      indicator: 'v' as const,
      content: <PhoneModel />,
    },
    {
      id: 'bgcolor',
      title: 'Background Color',
      showSwitch: false,
      indicator: 'v' as const,
      content: (
        <ColorPicker value={bgColor} onChange={(hex) => setBgColor(hex)} label="" />
      ),
    },
    {
      id: 'upload',
      title: 'Image',
      showSwitch: true,
      indicator: 'plus' as const,
      content: (
        <ImageUploader
          makeDragProps={(src: string, name?: string) => makeDragProps({ kind: 'image', src, name })}
          onQuickAdd={(src, name) => addLayer('image', src, name)}
          onDeleteImage={(src) => {
            // remove all layers with this src
            updateLayers(prev => prev.filter(l => l.src !== src));
            setSelectedLayerId(sel =>
              sel && layers.find(l => l.id === sel && l.src === src) ? null : sel
            );
          }}
        />
      ),
    },
    {
      id: 'wallet',
      title: 'NFT',
      showSwitch: true,
      indicator: 'plus' as const,
      content: (
        <WalletStep
          addresses={addresses}
          setAddresses={setAddresses}
          heliusApiKey="TODO!" //Add your Helius API key here for production use
          onPick={(url) => addLayer('nft', url)}
          makeDragProps={(src: string, name?: string) => makeDragProps({ kind: 'nft', src, name })}
          onQuickAdd={(src, name) => addLayer('nft', src, name)}
        />
      ),
    },
    {
      id: 'sticker',
      title: 'Sticker',
      showSwitch: true,
      indicator: 'plus' as const,
      content: (
        <StickerPanel
          makeDragProps={(p) => makeDragProps({ kind: 'sticker', src: p.src, name: p.name })}
          onQuickAdd={(src, name) => addLayer('sticker', src, name)}
        />
      ),
    },
    {
      id: 'text',
      title: 'Text',
      showSwitch: true,
      indicator: 'plus' as const,
      content: (
        <TextPanel
          makeDragProps={(payload) => makeDragProps(payload)}
          onQuickAdd={(src, name, meta) => addLayer('text', src, name, undefined, undefined, meta?.textId)}
        />
      ),
    },
  ], [addresses, addLayer, bgColor, layers, makeDragProps, setAddresses, updateLayers]);

  // ==========================================================================
  // Reset (clear localStorage + state)
  // ==========================================================================
  const resetDesigner = useCallback(() => {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || '';
        if (k.startsWith('solyd:')) toRemove.push(k);
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    } catch {}

    setLayers([]);
    layersRef.current = [];
    setSelectedLayerId(null);
    setAddresses([]);
    setBgColor('transparent');
    setActive({ wallet: false, upload: false, text: false, sticker: false });
    setOpen({ model: false, wallet: false, upload: false, bgcolor: false, sticker: false, text: false });
    setPanelView('settings');
    setPreviewDataUrl(null);
    setIsPreviewOpen(false);
    setUndoStack([]);
    setRedoStack([]);

    setTimeout(() => window.location.reload(), 60); // hard reload to clean slate
  }, []);

  // ==========================================================================
  // Render
  // ==========================================================================
  return (
    <div className="app-grid" style={{ ['--sidebar-width' as any]: SIDEBAR_WIDTH }}>
      {/* ===================== Designer (left/top) ===================== */}
      <main className="designer">
        {/* Header */}
        <div className="designer-header">
          <button
            className="backBtn"
            type="button"
            aria-label="Back to previous page"
            onClick={() => {
              if (window.history.length > 1) {
                window.history.back();
              } else {
                window.location.href = '/';
              }
            }}
          >
            <img src={backIcon} alt="" className="backIcon" />
          </button>

          <img src={fullLogo} alt="Brand logo" className="brand-logo" />
          <span className="brand-tag">Customizer</span>
        </div>

        {/* Canvas */}
        <div className="designer-inner" style={{ width: '100%', height: '100%' }}>
          <DesignerPanel
            canvas={<PhoneMockup bgColor={bgColor} />}
            layers={layers}
            onDropAsset={handlePanelDrop}
            onDropFiles={handlePanelFileDrop}
            onMoveLayer={moveLayer}
            selectedId={selectedLayerId}
            onSelect={setSelectedLayerId}
            registerExporter={registerExporterCb}
            onRemoveLayer={removeLayer}
            onReplaceLayerSrc={replaceLayerSrc}
            bgColor={bgColor}
            onTransformChange={updateLayerTransform}
            onMirrorChange={updateLayerMirror}
            kindEnabled={{
              image: !!active.upload,
              nft: !!active.wallet,
              text: !!active.text,
              sticker: !!active.sticker,
            }}
            isDraggingAsset={draggingAsset}
          />
        </div>
      </main>

      {/* ===================== Sidebar (right/bottom) ===================== */}
      <aside className="sidebar">
        {/* Tabs */}
        <div className="panel-header" role="tablist" aria-label="Sidebar modes">
          <button
            role="tab"
            aria-selected={panelView === 'settings'}
            className={`panel-tab ${panelView === 'settings' ? 'is-active' : ''}`}
            onClick={() => setPanelView('settings')}
            type="button"
          >
            Settings
          </button>
          <button
            role="tab"
            aria-selected={panelView === 'layers'}
            className={`panel-tab ${panelView === 'layers' ? 'is-active' : ''}`}
            onClick={() => setPanelView('layers')}
            type="button"
          >
            Layers
          </button>
        </div>

        {/* Content: Settings */}
        <div className="panel-content" style={{ display: panelView === 'settings' ? undefined : 'none' }}>
          {steps.map((step) => (
            <Accordion
              key={step.id}
              title={step.title}
              isOpen={!!open[step.id]}
              onToggle={() => setOpen((prev) => ({ ...prev, [step.id]: !prev[step.id] }))}
              showSwitch={!!step.showSwitch}
              switchChecked={step.showSwitch ? !!(active as any)[step.id] : undefined}
              onSwitchChange={
                step.showSwitch
                  ? (checked) => {
                      setActive((prev) => ({ ...prev, [step.id]: checked }));
                      setOpen((prev) => ({ ...prev, [step.id]: checked }));
                    }
                  : undefined
              }
              indicator={step.indicator}
              iconSrc={headerIcon}
              iconAlt=""
            >
              <div style={{ padding: '16px 0' }}>{step.content}</div>
            </Accordion>
          ))}

          {/* Actions: Info / Tutorial / Reset / Export */}
          <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => setShowWelcome(true)}
              style={{
                background: '#1a1a1a', color: '#fff', border: '1px solid #3a3a3a',
                padding: '10px 14px', borderRadius: '10px', fontWeight: '600', cursor: 'pointer',
              }}
              title="How it works"
            >
              Info
            </button>

            <button
              type="button"
              onClick={() => setShowTutorial(true)}
              style={{
                background: '#1a1a1a', color: '#fff', border: '1px solid #3a3a3a',
                padding: '10px 14px', borderRadius: '10px', fontWeight: '600', cursor: 'pointer',
              }}
              title="Watch a quick walkthrough"
            >
              Tutorial
            </button>

            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              style={{
                background: '#1a1a1a', color: '#fff', border: '1px solid #3a3a3a',
                padding: '10px 14px', borderRadius: '10px', fontWeight: '600', cursor: 'pointer',
              }}
            >
              Reset
            </button>

            <button
              type="button"
              onClick={async () => {
                if (!exporters) return;
                try {
                  const pretty = await exporters.getPreviewPng(); // UI mock with bg
                  setPreviewDataUrl(pretty);
                  const printable = await exporters.getPrintPng(); // production file (alpha)
                  setPrintDataUrl(printable);
                  setIsPreviewOpen(true);
                } catch (e) {
                  console.error('Export failed', e);
                }
              }}
              style={{
                background: '#9644EE', color: '#fff', border: 'none',
                padding: '10px 14px', borderRadius: '10px', fontWeight: '600', cursor: 'pointer',
              }}
            >
              Review Design
            </button>
          </div>
        </div>

        {/* Content: Layers */}
        <div className="panel-content" style={{ display: panelView === 'layers' ? undefined : 'none' }}>
          {layers.length === 0 ? (
            <div className="layers-empty">
              <p>No layers yet.</p>
              <p className="hint">Drag images/NFTs to the canvas or double-click to add.</p>
            </div>
          ) : (
            <div className="layers-list">
              {/* Render reversed so visually topmost = first row */}
              {(() => {
                const view = [...layers].reverse();
                const len = layers.length;

                return (
                  <div className="layers-list">
                    {view.map((l, viewIdx) => {
                      const realIdx = len - 1 - viewIdx;
                      const effectiveHidden = isLayerEffectivelyHidden(l);
                      const isDragging = dragRowIndex === viewIdx;

                      return (
                        <div
                          className={`layer-row ${selectedLayerId === l.id ? 'is-selected' : ''} ${isDragging ? 'is-dragging' : ''}`}
                          key={l.id}
                          onClick={() => setSelectedLayerId(l.id)}
                          role="button"
                          tabIndex={0}
                          draggable
                          onDragStart={(e) => {
                            setDragRowIndex(viewIdx);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/x-layer-index', String(viewIdx)); // store VIEW idx
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const fromView = Number(e.dataTransfer.getData('text/x-layer-index'));
                            const toView = viewIdx;
                            setDragRowIndex(null);
                            if (!Number.isInteger(fromView) || fromView === toView) return;

                            const fromReal = len - 1 - fromView;
                            const toReal = len - 1 - toView;
                            moveLayerRow(fromReal, toReal);
                          }}
                          onDragEnd={() => setDragRowIndex(null)}
                        >
                          <div className="layer-thumb">
                            <img src={l.src} alt={l.name || l.kind} />
                          </div>

                          <div className="layer-meta">
                            <div className="layer-title">
                              {l.name ||
                                (l.kind === 'nft' ? 'NFT' :
                                 l.kind === 'text' ? 'Text' :
                                 l.kind === 'sticker' ? 'Sticker' : 'Image')}
                            </div>
                            <div className="layer-sub">
                              {l.kind.toUpperCase()}
                              {effectiveHidden ? ' · Hidden' : ''}
                            </div>
                          </div>

                          {/* Reorder buttons (view is reversed) */}
                          <div className="layer-reorder">
                            <button
                              className="layer-arrow"
                              title="Move up"
                              aria-label="Move up"
                              onClick={(e) => { e.stopPropagation(); moveLayerDown(l.id); }}
                              disabled={realIdx === len - 1}
                              type="button"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M7 14l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                              </svg>
                            </button>

                            <button
                              className="layer-arrow"
                              title="Move down"
                              aria-label="Move down"
                              onClick={(e) => { e.stopPropagation(); moveLayerUp(l.id); }}
                              disabled={realIdx === 0}
                              type="button"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                              </svg>
                            </button>

                            <span className="layer-drag-handle" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
                          </div>

                          {/* Eye + Trash */}
                          <div className="layer-actions">
                            <button
                              className="layer-eye"
                              title={effectiveHidden ? 'Show layer' : 'Hide layer'}
                              onClick={(e) => { e.stopPropagation(); toggleLayerEye(l.id); }}
                              aria-label={effectiveHidden ? 'Show layer' : 'Hide layer'}
                              type="button"
                            >
                              <img
                                src={effectiveHidden ? eyeCrossed : eyeOpen}
                                alt=""
                                draggable={false}
                                style={{ width: 16, height: 16, display: 'block' }}
                              />
                            </button>

                            <button
                              className="layer-remove"
                              onClick={(e) => { e.stopPropagation(); removeLayer(l.id); }}
                              aria-label="Remove layer"
                              type="button"
                            >
                              <img
                                src={trash}
                                alt=""
                                draggable={false}
                                style={{ width: 16, height: 16, display: 'block' }}
                              />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </aside>

      {/* ===================== Preview & Reset Modals ===================== */}
      <PreviewDesign
        open={isPreviewOpen}
        previewSrc={previewDataUrl}   // pretty render with bg (what user sees)
        printSrc={printDataUrl}       // real print file (may have alpha)
        onClose={() => setIsPreviewOpen(false)}
      />

      <PopUp
        open={showResetConfirm}
        title="Reset designer?"
        message="Are you sure you want to reset the designer? This will clear your images, NFTs, layers, color and close all settings."
        confirmText="Yes, reset"
        cancelText="No"
        onConfirm={() => { setShowResetConfirm(false); resetDesigner(); }}
        onCancel={() => setShowResetConfirm(false)}
      />

      <Tutorial open={showTutorial} onOk={() => setShowTutorial(false)} />

      {/* ===================== Welcome (first visit) ===================== */}
      {showWelcome && (
        <Welcome
          onOk={() => {
            localStorage.setItem('solyd:welcome:dismissed', '1');
            setShowWelcome(false);
          }}
          onReturn={() => { setShowWelcome(false); }}
          open
        />
      )}
    </div>
  );
}
