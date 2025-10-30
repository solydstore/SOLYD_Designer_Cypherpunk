// WalletConnectionProvider.tsx
// ============================================================================
// Solana Wallet Connection Provider
// - Wraps app with ConnectionProvider, WalletProvider, WalletModalProvider
// - Uses Phantom + Solflare adapters (deduped by name)
// - Endpoint: devnet
// ============================================================================

import { useMemo } from 'react';
import type { FC, ReactNode } from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import {
  PhantomWalletAdapter,
  SolflareWalletAdapter,
} from '@solana/wallet-adapter-wallets';
import { clusterApiUrl } from '@solana/web3.js';

import '@solana/wallet-adapter-react-ui/styles.css';

// ============================================================================
// Props
// ============================================================================
interface ProviderProps {
  children: ReactNode;
}

// ============================================================================
// Component
// ============================================================================
export const WalletConnectionProvider: FC<ProviderProps> = ({ children }) => {
  // --------------------------------------------------------------------------
  // Endpoint (devnet)
  // --------------------------------------------------------------------------
  const endpoint = useMemo(() => clusterApiUrl('devnet'), []);

  // --------------------------------------------------------------------------
  // Wallet adapters (Phantom, Solflare) — deduped by adapter.name
  // --------------------------------------------------------------------------
  const wallets = useMemo(() => {
    // Instantiate adapters
    const adapters = [new PhantomWalletAdapter(), new SolflareWalletAdapter()];

    // Deduplicate adapters by name to avoid duplicate keys
    const unique = new Map<string, typeof adapters[0]>();
    adapters.forEach((adapter) => {
      if (!unique.has(adapter.name)) {
        unique.set(adapter.name, adapter);
      }
    });

    return Array.from(unique.values());
  }, []);

  // --------------------------------------------------------------------------
  // Providers tree
  // --------------------------------------------------------------------------
  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
};
