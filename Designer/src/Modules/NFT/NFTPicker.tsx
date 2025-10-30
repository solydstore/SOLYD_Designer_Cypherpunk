// Modules/NFT/NFTPicker.tsx
// ============================================================================
// NFTPicker
// - Lists NFTs for provided wallet addresses via Helius RPC
// - Filters by a manual allowlist of collections
// - Global search, modal filter by collection, pagination
// - Supports drag, click (pick), and double-click (quick add)
// ============================================================================

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import styles from './NFTPicker.module.css';

// Icons (keep paths as given)
import searchIcon from '../../assets/icons/search_1.svg';
import sortIcon from '../../assets/icons/sort_1.png';

// ============================================================================
// Paging
// ============================================================================
const PAGE_SIZE = 12;

/** =========================
 *  MANUAL ALLOWLIST (raw)
 *  ========================= */
export const ALLOWLIST_RAW: Array<{ name: string; address: string }> = [
  { name: 'Mad Lads', address: 'J1S9H3QjnRtBbbuD4HjPV6RpRhwuk4zKbxsnCHuTgh9w' },
  { name: 'DeGods', address: '6XxjKYFbcndh2gDcsUrmZgVEsoDxXMnfsaGY6fpTJzNr' },
  { name: 'SMB Gen2', address: 'SMBtHCCC6RYRutFEPb4gZqeBLUZbMNhRKaMKZZLHi7W' },
  { name: 'SMB Gen3', address: '8Rt3Ayqth4DAiPnW9MDFi63TiQJHmohfTWLMQFHi4KZH' },
  { name: '<Player2>', address: 'P2bPqREHLN3BpdRjKJeE1nRNKY72xdEUcdRH2V1x1ps' },
  { name: 'Famous Fox Federation', address: 'BUjZjAS2vbbb65g7Z1Ca9ZRVYoJscURG5L3AkVvHP9ac' },
  { name: 'Transdimensional Fox Federation', address: 'HbPtffcEzzSzZ1VJaTjaAJqTUQpfNeMkPqNG81dWE2Bi' },
  { name: 'Claynosaurz', address: '6mszaj17KSfVqADrQj3o4W3zoLMTykgmV37W4QadCczK' },
  { name: 'Frogana', address: 'C7on9fL8YFp5W6M7a6SvehMKBppauZXu2eYDTZG4BN2i' },
  { name: 'The Pond', address: 'G7yJVbEudW4k8gVGuCwqyMxQNNtR5EuisGMufWQ8d9qP' },
  { name: 'ICM "Investor Cult"', address: 'Dz8cv979gvaabybEhV3sSuDxJV9bqqehvt3BRSgPoRW3' },
  { name: 'Cyber Frogs', address: '2kEAck1FyW8TxB5SprEnasb4gkaahTdDV83wPtxm9y32' },
  { name: 'Tensorians', address: '5PA96eCFHJSFPY9SWFeRJUHrpoNF5XZL6RrE1JADXhxf' },
  { name: 'Play Solana NFT', address: 'PSP1JmwMdd3usfyYMXTXfnRNs4e1M1UeVo7hQRaFmLu' },
  { name: 'Bodoggos', address: '69k55dCTwiUPNgaTZ8FVMADorTvEGJEGuAGEB7m1qB1S' },
  { name: 'Pythenians', address: 'pyTh2UtBKfuDW6KCdT3swospYeoLmmKaGujWA91Moru' },
  { name: 'Oligarch', address: 'JE9tjZP9nGk6WhqzW6PEsX8Epxmd7aZLXZYy23VzxnDP' },
  { name: 'Dead King Society Kings', address: '7LxjzYdvXXDMxEmjS3aBC26ut4FMtDUae44nkHBPNVWP' },
  { name: 'Dead King Society Nobles', address: '4YSo5L8mA4rdgLDKK577xhsRbKVtCHLaTcQBBXyL8JXD' },
  { name: 'Lucid Drakes', address: 'GF85zrEsVAw2mTwdi9uuVTJoMP6aMM1MBKckay49tLH8' },
  { name: 'Sixnine', address: '69ddwY6QtoRpkGXkNdQXaMgVm1t3EqcJL7dZDCYeqRuD' },
  { name: 'Portals', address: '686ySfiH4RDLygPHzkhmmJ7eZcdc9Mt6jCKhVSRbymkM' },
  { name: 'Sol Decoders', address: '2usbcPABgseRHwff6HvdbtknfDJsnmRGPQd4CJtcT2Sy' },
  { name: 'Whal3s', address: '7hzkZbCtEZKYDLd1iTHgrtyA6nSptARJfq7BLVB3aRe9' },
  { name: 'Retardio Cousins', address: 'DUX8SZXLKigc84BBUcYjA7PuKe2SFwXFtQVgwmBsaXKm' },
  { name: 'Gummies', address: '9p6oG4bhKLycyhbhRGscYq6GbEDPDiGqLdXrJZtm5UWP' },
  { name: 'Power Grinders', address: 'J1dFYzDP2d3PnjaqUXvSNe4Wx4JkF1xtMKuNXLhSStPo' },
  { name: 'Saga Monkes', address: 'GokAiStXz2Kqbxwz2oqzfEXuUhE7aXySmBGEP7uejKXF' },
  { name: '0rophans', address: 'Ew4Dce4D4gjW8SfYiSce35V4VaGurCkiGKLFkKGsCVtC' },
  { name: 'Radiants', address: 'rad7j6PpBLzBas3Yrt59Tsd5ohVuyt614PkBYznBh1a' },
  { name: 'Deanslist', address: '5FusHaKEKjfKsmQwXNrhFcFABGGxu7iYCdbvyVSRe3Ri' },
  { name: 'Sharky', address: '5f2PvbmKd9pRLjKdMr8nrK8fNisLi7irjB6X5gopnKpB' },
  { name: 'Lifinity', address: 'BiwemBos3Su9QcNUiwkZMbSKi7m959t5oVpmPnM9Z3SH' },
  { name: 'Matrica Labs: Pixels', address: 'c0dc6d186dc3ce0ed09a4b9e02cbdaea399594c17560747168af504825398edb' },
  { name: 'Matrica Labs: Corrupted', address: '44e65f66d8dc71832f6671a01044ebd0121b69462f8af1f6274f45b53fcbfaed' },
  { name: 'Degenerate Ape Academy', address: 'HF6SFg5RkWNQrEhmnXV7H8EmLPxg3jDaggEni1SMVAi6' },
  { name: 'Pesky Penguins', address: 'DjdF3JdTBY9UTy47PHFXbTnhuQxdDi87SunVARBMnteY' },
  { name: 'Galactic Gecko Space Garage', address: 'J6RJFQfLgBTcoAt3KoZFiTFW9AbufsztBNDgZ7Znrp1Q' },
  { name: 'Smyths', address: 'CLBrjmoDCFvrW8ukxXtDrBXWkL7Yx8PKspKaBPFxhpmL' },
  { name: 'Meegos', address: 'HNv9G2NxgZEWLxmzFqSCWYk4moUYvNrWjbq6AY2AHJKF' },
  { name: 'Heist', address: '6d9pvGuM6iG9GVuxRzSVHEQCdy44arm6oyqu6aUzrzLo' },
  { name: 'Defi Dungeons', address: '2scFxeoURimNCY9msxt6pwARLcAuARkWy9ivbvSbTrJu' },
  { name: 'Boogle', address: '911f8ffcdca15433b06d88408c9a851da2c07aac498296263b568a45881637fe' },
  { name: 'Taiyo Robotics', address: 'HJx4HRAT3RiFq7cy9fSrvP92usAmJ7bJgPccQTyroT2r' },
  { name: 'Okay Bears', address: '3saAedkM9o5g1u5DCqsuMZuC4GRqPB4TuMkvSsSVvGQ3' },
  { name: 'Claynosaurz: Call of Saga', address: '1yPMtWU5aqcF72RdyRD5yipmcMRC8NGNK59NvYubLkZ' },
  { name: 'Degenerate Trash Pandas', address: 'GoLMLLR6iSUrA6KsCrFh7f45Uq5EHFQ3p8RmzPoUH9mb' },
  { name: 'Chimpions', address: '2k8iNEAB6EK8TyK2KtFdPzWp9tmW7dHpDbBhT6hPNMD8' },
  { name: 'Stoned Ape Crew', address: '6o3ggULJGUBX8CvsGhomfZFirUYdH3wVdgT2d4Q7yHb8' },
  { name: 'Zero Monke Biz', address: '89Xwuah6o9Y2q91EREgsc1wKeFHYyfXEZKqPFRBNrfhv' },
  { name: 'SOLYD', address: 'BEq2KNCh2rXBRQqLrNTZMLBKTcG8EVRqQ2EayWGttKeU' },
  { name: 'Thugbirdz', address: '97f77fe5eab0a0620af61fe6949277690e52cb073ac2c825aa3cc3efb3db519c' },
  { name: 'Cets', address: 'LouoPer39a8x9KZ4nWXmeSFetgorr82pEErhU9EmxZW' },
  { name: 'Sensei', address: 'GMoemLuVAksjvGph8dmujuqijWsodt7nJsvwoMph3uzj' },
];

// ============================================================================
// Allowlist (deduped + A→Z by name)
// ============================================================================
/** Dedupe by address, then sort A→Z by name */
const ALLOWLIST: Array<{ name: string; address: string }> = (() => {
  const byAddr = new Map<string, { name: string; address: string }>();
  for (const item of ALLOWLIST_RAW) {
    byAddr.set(item.address.toLowerCase(), item); // last write wins
  }
  return Array.from(byAddr.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
  );
})();

// ============================================================================
// Default drag props factory (uses the tile's <img> as drag image)
// NOTE: Type name referenced here is declared later; TS handles type order.
// ============================================================================
const makeDefaultDragProps: DragPropsMaker = (_src, _name) => ({
  draggable: true,
  onDragStart: (e) => {
    // Use the tile's own <img> as the drag image
    const tile = e.currentTarget as HTMLElement;
    const imgEl = tile.querySelector('img');
    if (imgEl && e.dataTransfer?.setDragImage) {
      // center the preview under the cursor a bit (tweak as you like)
      const w = imgEl.naturalWidth || imgEl.width || 120;
      const h = imgEl.naturalHeight || imgEl.height || 120;
      e.dataTransfer.setDragImage(imgEl, Math.floor(w / 2), Math.floor(h / 2));
    }

    // Optional: also put the URL on the drag payload for drop targets
    const url = (imgEl as HTMLImageElement)?.src;
    if (url && e.dataTransfer) {
      e.dataTransfer.setData('text/uri-list', url);
      e.dataTransfer.setData('text/plain', url);
      e.dataTransfer.effectAllowed = 'copyMove';
    }
  },
});

// ============================================================================
// Allowlist lookup helpers
// ============================================================================
const ALLOW_ADDR_SET = new Set(ALLOWLIST.map(a => a.address.toLowerCase()));
const ALLOW_ADDR_TO_NAME = new Map(ALLOWLIST.map(a => [a.address.toLowerCase(), a.name]));

function getCollectionAddress(nft: any): string | undefined {
  const fromGrouping = nft?.grouping?.find((g: any) => g?.group_key === 'collection')?.group_value;
  if (fromGrouping) return String(fromGrouping);
  return undefined;
}

function toAllowlisted(nft: any) {
  const colAddr = getCollectionAddress(nft);
  if (!colAddr) return { nft, allowed: false as const, projectName: undefined as string | undefined, colAddr: undefined as string | undefined };
  const key = colAddr.toLowerCase();
  const allowed = ALLOW_ADDR_SET.has(key);
  const projectName = ALLOW_ADDR_TO_NAME.get(key);
  return { nft, allowed: !!allowed, projectName, colAddr };
}

// ============================================================================
// Data fetch (Helius RPC)
// ============================================================================
async function fetchNFTs(address: string, apiKey: string) {
  const res = await fetch(`https://mainnet.helius-rpc.com/?api-key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 'nft-fetch',
      method: 'getAssetsByOwner',
      params: {
        ownerAddress: address,
        page: 1,
        limit: 1000,
        displayOptions: { showUnverifiedCollections: true },
      },
    }),
  });
  const json = await res.json();
  return (json.result?.items || []).filter((i: any) => i.content?.links?.image);
}

// ============================================================================
/* Drag props type (duplicated exactly as provided; do not modify) */
// ============================================================================
type DragPropsMaker = (src: string, name?: string) => {
  draggable: true;
  onDragStart: (e: React.DragEvent) => void;
};

// ============================================================================
// Component
// ============================================================================
export default function NFTPicker({
  addresses,
  heliusApiKey,
  onPick,
  makeDragProps,
  onQuickAdd,
}: {
  addresses: string[];
  heliusApiKey: string;
  onPick?: (url: string) => void;
  makeDragProps?: DragPropsMaker;
  onQuickAdd?: (src: string, name?: string) => void;
}) {
  // ---- HOOKS ----
  const [allNfts, setAllNfts] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  // global search
  const [query, setQuery] = useState('');

  // filter modal
  const [filterOpen, setFilterOpen] = useState(false);
  const [modalQuery, setModalQuery] = useState(''); // NEW: search inside modal

  // selected collections (addresses) for the filter. Default: ALL approved.
  const allApprovedAddresses = useMemo(() => ALLOWLIST.map(a => a.address), []);
  const [selectedCollections, setSelectedCollections] = useState<string[]>(allApprovedAddresses);

  const isFilterActive = selectedCollections.length !== allApprovedAddresses.length;

  // Close on ESC
  const onKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') setFilterOpen(false);
  }, []);
  useEffect(() => {
    if (filterOpen) {
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }
  }, [filterOpen, onKeyDown]);

  // fetch
  useEffect(() => {
    if (addresses.length === 0) {
      setAllNfts([]);
      setPage(1);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all(addresses.map((addr) => fetchNFTs(addr, heliusApiKey)))
      .then((results) => {
        if (cancelled) return;
        const merged = results.flat();

        // Allowlist gate
        const decorated = merged.map(toAllowlisted);
        const allowedOnly = decorated.filter(d => d.allowed).map(d => {
          return { ...d.nft, __projectName: d.projectName, __collectionAddress: d.colAddr };
        });

        setAllNfts(allowedOnly);
        setPage(1);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [addresses, heliusApiKey]);

  // counts per project (among fetched + allowed)
  const projectCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const nft of allNfts) {
      const addr = String(nft.__collectionAddress || '').toLowerCase();
      if (!addr) continue;
      map.set(addr, (map.get(addr) || 0) + 1);
    }
    return map;
  }, [allNfts]);

  // Sorted + Modal-filtered allowlist
  const visibleAllowlist = useMemo(() => {
    const q = modalQuery.trim().toLowerCase();
    if (!q) return ALLOWLIST; // already sorted A→Z
    return ALLOWLIST.filter(({ name, address }) =>
      name.toLowerCase().includes(q) || address.toLowerCase().includes(q)
    );
  }, [modalQuery]);

  // apply text query + project filter
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const selectedSet = new Set(selectedCollections.map(a => a.toLowerCase()));
    return allNfts.filter((nft) => {
      const inSelected =
        nft.__collectionAddress && selectedSet.has(String(nft.__collectionAddress).toLowerCase());
      if (!inSelected) return false;

      if (!q) return true;
      const name = String(nft?.content?.metadata?.name || '').toLowerCase();
      const sym = String(nft?.content?.metadata?.symbol || '').toLowerCase();
      const proj = String(nft?.__projectName || '').toLowerCase();
      return name.includes(q) || sym.includes(q) || proj.includes(q);
    });
  }, [allNfts, query, selectedCollections]);

  // pagination slices
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const start = (page - 1) * PAGE_SIZE;
  const current = filtered.slice(start, start + PAGE_SIZE);

  // ---- Early returns ----
  if (addresses.length === 0) return <div className={styles.messages}></div>;
  if (loading) return <div className={styles.messages}>Loading NFTs…</div>;

  // grid slots
  const slots = Array.from({ length: PAGE_SIZE }).map((_, idx) => {
    const nft = current[idx];
    if (!nft) return <div key={`empty-${idx}`} className={`${styles.tile} ${styles.empty}`} />;
    const url = nft.content.links.image;
    const nftName = nft.content?.metadata?.name || 'NFT';
    const projectName = nft.__projectName || 'Allowed Collection';
    const displayTitle = projectName ? `${projectName} — ${nftName}` : nftName;

    return (
      <div
        key={nft.id || `${url}-${idx}`}
        className={styles.tile}
        title={displayTitle}
        onClick={() => onPick?.(url)}
        onDoubleClick={() => onQuickAdd?.(url, displayTitle)}
        {...(makeDragProps ? makeDragProps(url, displayTitle) : makeDefaultDragProps(url, displayTitle))}
      >
        <img src={url} alt={displayTitle} className={styles.image} />
        <div className={styles.caption} aria-hidden="true">
          <span className={styles.captionText}>{displayTitle}</span>
        </div>
      </div>
    );
  });

  // modal handlers
  const toggleAddr = (addr: string) => {
    setSelectedCollections((prev) => {
      const set = new Set(prev);
      if (set.has(addr)) set.delete(addr);
      else set.add(addr);
      return Array.from(set);
    });
  };

  const selectAll = () => setSelectedCollections(ALLOWLIST.map(a => a.address));
  const clearAll = () => setSelectedCollections([]);

  const applyFilter = () => {
    setPage(1);
    setFilterOpen(false);
  };

  return (
    <div className={styles.wrapper}>
      {/* Toolbar */}
      <div className={styles.toolbar}>
        <div className={styles.bubble} title="Search NFTs">
          <img src={searchIcon} className={styles.bubbleIcon} alt="Search" />
          <input
            className={styles.searchInput}
            placeholder="Search by NFT or Project"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <button
          type="button"
          className={`${styles.bubble} ${styles.filterBtn} ${isFilterActive ? styles.filterBtnActive : ''}`}
          onClick={() => { setFilterOpen(true); setModalQuery(''); }}
          title={isFilterActive ? 'Filter (active)' : 'Filter'}
        >
          <img src={sortIcon} className={styles.bubbleIcon} alt="Filter" />
          <span>
            Filter{isFilterActive ? ` (${selectedCollections.length})` : ''}
          </span>
        </button>
      </div>

      {/* Grid */}
      <div className={styles.grid}>{slots}</div>

      {/* Pagination */}
      <div className={styles.pagination}>
        <button disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
          Previous
        </button>
        <span>
          Page {page} of {pageCount}
        </span>
        <button disabled={page === pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))}>
          Next
        </button>
      </div>

      {/* ===== FILTER MODAL ===== */}
      {filterOpen && (
        <div className={styles.modalOverlay} onClick={() => setFilterOpen(false)}>
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="filterTitle"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h3 id="filterTitle">Select approved projects</h3>
              <button className={styles.iconBtn} onClick={() => setFilterOpen(false)} aria-label="Close">×</button>
            </div>

            <div className={styles.modalSubheader}>
              <button className={styles.pillBtn} onClick={selectAll}>Select all</button>
              <button className={styles.pillBtn} onClick={clearAll}>Clear</button>
              {isFilterActive && <span className={styles.activeChip}>Active</span>}
            </div>

            {/* NEW: search inside the modal */}
            <div className={styles.modalSearchRow}>
              <input
                className={styles.modalSearchInput}
                placeholder="Search projects or addresses"
                value={modalQuery}
                onChange={(e) => setModalQuery(e.target.value)}
                autoFocus
              />
            </div>

            <div className={styles.modalList}>
              {visibleAllowlist.map(({ name, address }) => {
                const id = `chk-${address}`;
                const checked = selectedCollections.includes(address);
                const count = projectCounts.get(address.toLowerCase()) || 0;
                return (
                  <label key={address} className={styles.checkboxRow} htmlFor={id} title={address}>
                    <input
                      id={id}
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAddr(address)}
                    />
                    <span className={styles.checkLabel}>
                      <span className={styles.projName}>{name}</span>
                      <span className={styles.addrFull}>{address}</span>
                    </span>
                    <span className={styles.countBadge}>{count}</span>
                  </label>
                );
              })}
              {visibleAllowlist.length === 0 && (
                <div className={styles.emptyState}>No projects match your search.</div>
              )}
            </div>

            <div className={styles.modalFooter}>
              <button className={styles.primaryBtn} onClick={applyFilter}>Apply</button>
              <button className={styles.secondaryBtn} onClick={() => setFilterOpen(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
