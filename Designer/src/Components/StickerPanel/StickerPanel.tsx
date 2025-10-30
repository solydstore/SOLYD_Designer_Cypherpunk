// Panels/StickerPanel.tsx
// ============================================================================
// Sticker Browser Panel
// - Loads sticker assets via Vite's import.meta.glob
// - Search across names/paths
// - Filter by "partner" (derived from folder names)
// - Pagination + drag-to-canvas + double-click quick add
// ============================================================================

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import styles from './StickerPanel.module.css';

// Assets (toolbar icons)
import searchIcon from '../../assets/icons/search_1.svg';
import sortIcon from '../../assets/icons/sort_1.png';

// ============================================================================
// Types & constants
// ============================================================================
type DragPropsMaker = (payload: { kind: 'sticker'; src: string; name?: string }) => {
  draggable: true;
  onDragStart: (e: React.DragEvent) => void;
};

const PAGE_SIZE = 16;

type CatalogItem = {
  id: string;
  src: string;
  name: string;
  partner: string;   // parent folder in /stickers/*
  path: string;      // relative lowercase path for search
};

// ============================================================================
// Component
// ============================================================================
export default function StickerPanel({
  makeDragProps,
  onQuickAdd,
}: {
  makeDragProps?: DragPropsMaker;
  onQuickAdd?: (src: string, name?: string) => void;
}) {
  // ----------------------------------------------------------------------------
  // Catalog: load every image under src/assets/stickers/**  (Vite: import.meta.glob)
  // ----------------------------------------------------------------------------
  const catalog = useMemo<CatalogItem[]>(() => {
    const mods: Record<string, string> = import.meta.glob(
      [
        '/src/assets/stickers/**/*.png',
        '/src/assets/stickers/**/*.jpg',
        '/src/assets/stickers/**/*.jpeg',
        '/src/assets/stickers/**/*.svg',
        '/src/assets/stickers/**/*.webp',
        '/src/assets/stickers/**/*.gif',
      ],
      { eager: true, as: 'url' } as any
    ) as unknown as Record<string, string>;

    const items = Object.entries(mods).map(([absPath, url]) => {
      const rel = absPath.split('/assets/stickers/')[1] || '';
      const parts = rel.split('/');
      const file = parts.pop() || '';
      const base = file.replace(/\.[^.]+$/, '');
      const name = base.replace(/[_-]+/g, ' ').trim() || 'Sticker';
      const partner = parts.length ? parts[0] : 'General';
      return {
        id: absPath,
        src: url,
        name,
        partner,
        path: rel.toLowerCase(),
      };
    });

    // ⛔️ Intentionally not globally sorting by name to preserve partner grouping
    // items.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

    return items;
  }, []);

  // ----------------------------------------------------------------------------
  // Derived partner metadata
  // ----------------------------------------------------------------------------
  // Partners (A→Z)
  const partnersAZ = useMemo(() => {
    const set = new Set<string>();
    for (const it of catalog) set.add(it.partner);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
  }, [catalog]);

  // Counts per partner (for modal badges)
  const partnerCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of catalog) {
      map.set(it.partner, (map.get(it.partner) || 0) + 1);
    }
    return map;
  }, [catalog]);

  // ----------------------------------------------------------------------------
  // Search & filter state
  // ----------------------------------------------------------------------------
  // Global search (stickers)
  const [query, setQuery] = useState('');

  // Modal state (partners filter)
  const [filterOpen, setFilterOpen] = useState(false);
  const [modalQuery, setModalQuery] = useState('');

  // Selected partners; default ALL (and include new ones if they appear)
  const [selectedPartners, setSelectedPartners] = useState<string[]>([]);
  useEffect(() => {
    setSelectedPartners((prev) => {
      if (prev.length === 0) return partnersAZ;
      const set = new Set(prev);
      for (const p of partnersAZ) if (!set.has(p)) set.add(p);
      return Array.from(set);
    });
  }, [partnersAZ]);

  const isFilterActive = selectedPartners.length !== partnersAZ.length;

  // Close modal with ESC
  const onKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') setFilterOpen(false);
  }, []);
  useEffect(() => {
    if (filterOpen) {
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }
  }, [filterOpen, onKeyDown]);

  // ----------------------------------------------------------------------------
  // Pagination
  // ----------------------------------------------------------------------------
  const [page, setPage] = useState(1);

  // Reset to first page when inputs change
  useEffect(() => { setPage(1); }, [query, selectedPartners]);

  // ----------------------------------------------------------------------------
  // Filtering + sorting
  // ----------------------------------------------------------------------------
  // Filtered list (no sort here)
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const allow = new Set(selectedPartners.map((p) => p.toLowerCase()));

    return catalog.filter((c) => {
      const okPartner = allow.has(c.partner.toLowerCase());
      if (!okPartner) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.path.includes(q);
    });
  }, [catalog, query, selectedPartners]);

  // ✅ Grouped sort: by partner order (partnersAZ), then by name within partner
  const sorted = useMemo(() => {
    const order = new Map<string, number>(partnersAZ.map((p, i) => [p.toLowerCase(), i]));
    return [...filtered].sort((a, b) => {
      const ai = order.get(a.partner.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
      const bi = order.get(b.partner.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
      if (ai !== bi) return ai - bi;
      return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    });
  }, [filtered, partnersAZ]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));

  // Clamp page within bounds when pageCount changes
  useEffect(() => {
    setPage((p) => Math.min(Math.max(1, p), pageCount));
  }, [pageCount]);

  // ----------------------------------------------------------------------------
  // Current page slice + tile rendering
  // ----------------------------------------------------------------------------
  const start = (page - 1) * PAGE_SIZE;
  const current = sorted.slice(start, start + PAGE_SIZE);

  // Tiles (always PAGE_SIZE for grid)
  const tiles = Array.from({ length: PAGE_SIZE }).map((_, i) => {
    const it = current[i];
    if (!it) return <div key={`empty-${i}`} className={`${styles.tile} ${styles.empty}`} />;
    return (
      <div
        key={it.id}
        className={styles.tile}
        title={`${it.partner} — ${it.name}`}
        onDoubleClick={() => onQuickAdd?.(it.src, it.name)}
        {...(makeDragProps ? makeDragProps({ kind: 'sticker', src: it.src, name: it.name }) : ({} as any))}
      >
        <img className={styles.image} src={it.src} alt={it.name} draggable={false} />
        <div className={styles.caption} aria-hidden="true">
          <span className={styles.captionText}>{it.name}</span>
        </div>
      </div>
    );
  });

  // ----------------------------------------------------------------------------
  // Modal helpers
  // ----------------------------------------------------------------------------
  const togglePartner = (p: string) => {
    setSelectedPartners((prev) => {
      const set = new Set(prev);
      if (set.has(p)) set.delete(p);
      else set.add(p);
      return Array.from(set);
    });
  };
  const selectAll = () => setSelectedPartners(partnersAZ);
  const clearAll = () => setSelectedPartners([]);
  const applyFilter = () => { setPage(1); setFilterOpen(false); };

  // partners shown in modal (A→Z), filtered by modalQuery
  const visiblePartners = useMemo(() => {
    const q = modalQuery.trim().toLowerCase();
    if (!q) return partnersAZ;
    return partnersAZ.filter((p) => p.toLowerCase().includes(q));
  }, [partnersAZ, modalQuery]);

  // ----------------------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------------------
  return (
    <div className={styles.wrapper}>
      {/* ───────────────────── Toolbar ───────────────────── */}
      <div className={styles.toolbar}>
        {/* Search field */}
        <div className={styles.bubble} title="Search stickers">
          <img src={searchIcon} className={styles.bubbleIcon} alt="Search" />
          <input
            className={styles.searchInput}
            placeholder="Search Stickers"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {/* Filter open button */}
        <button
          type="button"
          className={`${styles.bubble} ${styles.filterBtn} ${isFilterActive ? styles.filterBtnActive : ''}`}
          onClick={() => { setFilterOpen(true); setModalQuery(''); }}
          title={isFilterActive ? 'Filter (active)' : 'Filter'}
        >
          <img src={sortIcon} className={styles.bubbleIcon} alt="Filter" />
          <span>Filter{isFilterActive ? ` (${selectedPartners.length})` : ''}</span>
        </button>
      </div>

      {/* ───────────────────── Grid ───────────────────── */}
      <div className={styles.grid}>{tiles}</div>

      {/* ───────────────────── Pagination ───────────────────── */}
      <div className={styles.pagination}>
        <button disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
          Previous
        </button>
        <span>Page {page} of {pageCount}</span>
        <button disabled={page === pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))}>
          Next
        </button>
      </div>

      {/* ───────────────────── Filter Modal ───────────────────── */}
      {filterOpen && (
        <div className={styles.modalOverlay} onClick={() => setFilterOpen(false)}>
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="stickerFilterTitle"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className={styles.modalHeader}>
              <h3 id="stickerFilterTitle">Select sticker partners</h3>
              <button className={styles.iconBtn} onClick={() => setFilterOpen(false)} aria-label="Close">×</button>
            </div>

            {/* Subheader actions */}
            <div className={styles.modalSubheader}>
              <button className={styles.pillBtn} onClick={selectAll}>Select all</button>
              <button className={styles.pillBtn} onClick={clearAll}>Clear</button>
              {isFilterActive && <span className={styles.activeChip}>Active</span>}
            </div>

            {/* Search within partners */}
            <div className={styles.modalSearchRow}>
              <input
                className={styles.modalSearchInput}
                placeholder="Search partners"
                value={modalQuery}
                onChange={(e) => setModalQuery(e.target.value)}
                autoFocus
              />
            </div>

            {/* Partner checklist */}
            <div className={styles.modalList}>
              {visiblePartners.map((p) => {
                const id = `partner-${p}`;
                const checked = selectedPartners.includes(p);
                const count = partnerCounts.get(p) || 0;
                return (
                  <label key={p} className={styles.checkboxRow} htmlFor={id} title={p}>
                    <input id={id} type="checkbox" checked={checked} onChange={() => togglePartner(p)} />
                    <span className={styles.checkLabel}><span className={styles.projName}>{p}</span></span>
                    <span className={styles.countBadge}>{count}</span>
                  </label>
                );
              })}
              {visiblePartners.length === 0 && (
                <div className={styles.emptyState}>No partners match your search.</div>
              )}
            </div>

            {/* Footer actions */}
            <div className={styles.modalFooter}>
              <button className={styles.primaryBtn} onClick={applyFilter}>Apply</button>
              <button className={styles.secondaryBtn} onClick={() => setFilterOpen(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────── Footer/Disclaimer ───────────────────── */}
      <p className={styles.disclaimer}>
        Would you like to add your projects stickers? 
        <br />Fill this <a href="https://docs.google.com/forms/d/e/1FAIpQLSeESw35OPQlwsW_I1zWFrlOJyznitEY4WNG1HbF93HJlysgDA/viewform" target="_blank" rel="noopener noreferrer">Form</a> to apply.
      </p>
    </div>
  );
}
