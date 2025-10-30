// WalletStep/WalletStep.tsx
// ============================================================================
// WalletStep
// - Manages a list of connected Solana wallet addresses
// - Uses wallet adapter modal to add wallets, shows bubbles per wallet
// - Passes addresses to NFTPicker for browsing/dragging NFTs
// ============================================================================

import React, { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import NFTPicker from '../../Modules/NFT/NFTPicker';
import styles from './WalletStep.module.css';

// ============================================================================
// Utils
// ============================================================================
function shortenAddress(addr: string): string {
  if (!addr) return '';
  return `${addr.slice(0, 4)}...${addr.slice(-4)}`;
}

// ============================================================================
// Types
// ============================================================================
type WalletMeta = {
  icon?: string;
  name?: string;
};

type DragPropsMaker = (src: string, name?: string) => {
  draggable: true;
  onDragStart: (e: React.DragEvent) => void;
};

// ============================================================================
// Component
// ============================================================================
export default function WalletStep({
  addresses,
  setAddresses,
  heliusApiKey,
  onPick,
  makeDragProps,
  onQuickAdd,
}: {
  addresses: string[];
  setAddresses: React.Dispatch<React.SetStateAction<string[]>>;
  heliusApiKey: string;
  onPick?: (url: string) => void;
  makeDragProps?: DragPropsMaker;
  onQuickAdd?: (src: string, name?: string) => void;
}) {
  const { publicKey, connected, disconnect, wallet } = useWallet();
  const { setVisible } = useWalletModal();
  const [meta, setMeta] = useState<Record<string, WalletMeta>>({});

  // --------------------------------------------------------------------------
  // When a wallet connects, store address + wallet metadata, then disconnect
  // (so the user can add multiple wallets as bubbles)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (connected && publicKey) {
      const address = publicKey.toBase58();
      setAddresses((prev) => (prev.includes(address) ? prev : [...prev, address]));
      const icon = wallet?.adapter?.icon;
      const name = wallet?.adapter?.name;
      setMeta((prev) => (address in prev ? prev : { ...prev, [address]: { icon, name } }));
      disconnect();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, publicKey]);

  // --------------------------------------------------------------------------
  // Remove an address bubble + its stored metadata
  // --------------------------------------------------------------------------
  const removeAddress = (addr: string) => {
    setAddresses((prev) => prev.filter((a) => a !== addr));
    setMeta((prev) => {
      const next = { ...prev };
      delete next[addr];
      return next;
    });
  };

  // --------------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------------
  return (
    <div className={styles.wrapper}>
      {/* Wallet bubbles row (3 per row on desktop per your CSS) */}
      <div className={styles.grid}>
        {addresses.map((addr) => {
          const m = meta[addr] || {};
          return (
            <div key={addr} className={styles.bubble} title={m.name || 'Wallet'}>
              <div className={styles.iconWrap}>
                {m.icon ? <img src={m.icon} alt="" className={styles.iconImg} /> : <div className={styles.iconFallback}>W</div>}
              </div>
              <span className={styles.addr}>{shortenAddress(addr)}</span>
              <button
                className={styles.removeBtn}
                onClick={() => removeAddress(addr)}
                aria-label="Remove wallet"
                type="button"
              >
                ×
              </button>
            </div>
          );
        })}

        {/* ADD wallet bubble */}
        <button type="button" className={`${styles.bubble} ${styles.addBubble}`} onClick={() => setVisible(true)}>
          <span className={styles.addPlus}>+</span>
          <span className={styles.addLabel}>Add New Wallet</span>
        </button>
      </div>

      {/* NFT Picker below bubbles */}
      <NFTPicker
        addresses={addresses}
        heliusApiKey={heliusApiKey}
        onPick={onPick}
        makeDragProps={makeDragProps}
        onQuickAdd={onQuickAdd}
      />

      <p className={styles.disclaimer}>
        Apply to have new collections available at the following 
        <br />
        <a href="https://docs.google.com/forms/d/e/1FAIpQLSeOK724t4t6Jrp2BnpFT0doZPeAjkblkOIB2ZligJP9D7yvSw/viewform" target="_blank" rel="noopener noreferrer">
          Form
        </a>
      </p>
    </div>
  );
}
