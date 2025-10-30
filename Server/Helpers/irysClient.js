import { Uploader } from '@irys/upload';
import { Solana } from '@irys/upload-solana';
import bs58 from 'bs58';

let singleton = null;

function normalizeKey(raw) {
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    const arr = JSON.parse(trimmed);
    if (!Array.isArray(arr)) throw new Error('Invalid Solana keypair JSON.');
    return bs58.encode(Uint8Array.from(arr));
  }
  return trimmed; // base58 already
}

/**
 * Returns a cached Irys uploader instance (singleton).
 */
export async function getIrys({ WALLET_PRIVATE_KEY, RPC_ENDPOINT }) {
  if (singleton) return singleton;
  if (!WALLET_PRIVATE_KEY || !WALLET_PRIVATE_KEY.trim()) {
    throw new Error('WALLET_PRIVATE_KEY env var is missing.');
  }

  console.log('🛰️ Initializing Irys uploader (singleton)…');
  const privateKeyBase58 = normalizeKey(WALLET_PRIVATE_KEY);
  singleton = await Uploader(Solana).withWallet(privateKeyBase58, {
    rpcUrl: RPC_ENDPOINT,
  });
  console.log('✅ Irys uploader initialized.');
  return singleton;
}
