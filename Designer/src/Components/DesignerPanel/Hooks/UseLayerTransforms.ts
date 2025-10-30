// Hooks/UseLayerTransforms.ts
// ============================================================================
// Centralized hook for managing per-layer transforms (scale + rotation)
// Keeps both React state and a ref for immediate reads without re-renders.
// ============================================================================

import { useCallback, useRef, useState } from 'react';
import { clamp, normalizeDeg } from '../Utils/geom';

// ============================================================================
// Types
// ============================================================================
export type XfState = Record<string, { scale: number; rotation: number }>;

// ============================================================================
// Hook
// ============================================================================
export function useLayerTransforms() {
  // --------------------------------------------------------------------------
  // State + ref sync
  // --------------------------------------------------------------------------
  const [xf, setXf] = useState<XfState>({});
  const xfRef = useRef(xf);
  xfRef.current = xf; // keep ref always up to date with latest state

  // --------------------------------------------------------------------------
  // Get transform for a given layer
  // Returns defaults if missing
  // --------------------------------------------------------------------------
  const getXf = useCallback(
    (id: string) => xfRef.current[id] ?? { scale: 1, rotation: 0 },
    []
  );

  // --------------------------------------------------------------------------
  // Update transform for a given layer
  // Automatically clamps scale and normalizes rotation degrees
  // --------------------------------------------------------------------------
  const setXfFor = useCallback(
    (id: string, next: Partial<{ scale: number; rotation: number }>) => {
      setXf(prev => {
        const cur = prev[id] ?? { scale: 1, rotation: 0 };
        const merged = {
          scale: clamp(next.scale ?? cur.scale, 0.2, 4),
          rotation: normalizeDeg(next.rotation ?? cur.rotation),
        };
        return { ...prev, [id]: merged };
      });
    },
    []
  );

  // --------------------------------------------------------------------------
  // Return API
  // --------------------------------------------------------------------------
  return { xf, xfRef, getXf, setXfFor };
}
