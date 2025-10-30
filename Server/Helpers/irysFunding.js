// Helpers/irysFunding.js

/**
 * Ensure the wallet has enough for this upload; only fund the shortfall (+buffer).
 * Returns an object { didFund, needWithBuffer, loadedBefore, loadedAfter }.
 *
 * @param {import('@irys/upload').Uploader} irys
 * @param {number} totalBytes
 * @param {number} [bufferPercent=50]
 */
export async function ensureFunds(irys, totalBytes, bufferPercent = 50) {
  console.log('💰 Checking funding requirements…');

  const atomicPrice = await irys.getPrice(totalBytes);
  const price = BigInt(String(atomicPrice));
  const needWithBuffer = (price * BigInt(100 + bufferPercent)) / 100n;

  const loadedBefore = await getLoaded(irys);

  console.log(`🔍 Balance: ${loadedBefore} | Need: ${needWithBuffer}`);

  let didFund = false;
  if (needWithBuffer > loadedBefore) {
    const shortfall = needWithBuffer - loadedBefore;
    console.log(`💸 Funding shortfall: ${shortfall} atomic units…`);
    await irys.fund(shortfall.toString());
    await waitUntilBalanceAtLeast(irys, needWithBuffer);
    didFund = true;
    console.log('✅ Funding successful.');
  } else {
    console.log('👍 Existing balance sufficient, no funding needed.');
  }

  const loadedAfter = await getLoaded(irys);
  return { didFund, needWithBuffer, loadedBefore, loadedAfter };
}

/**
 * Prefund to cover roughly (prefundMultiplier × this request size).
 * Example: if one upload call = 350 KB total, and multiplier = 50,
 * aim to have balance for ~50× that size (with the same buffer logic).
 *
 * @param {import('@irys/upload').Uploader} irys
 * @param {number} totalBytes  Bytes for THIS request (sum of files)
 * @param {number} [bufferPercent=50]
 * @param {number} [prefundMultiplier=50]
 */
export async function ensurePrefundForMultiplier(
  irys,
  totalBytes,
  bufferPercent = 50,
  prefundMultiplier = 50
) {
  console.log(`💰 Prefund check (multiplier x${prefundMultiplier})…`);

  const targetAtomic = BigInt(String(await irys.getPrice(totalBytes * prefundMultiplier)));
  const targetWithBuffer = (targetAtomic * BigInt(100 + bufferPercent)) / 100n;

  const loaded = await getLoaded(irys);
  console.log(`🔍 Balance: ${loaded} | Target: ${targetWithBuffer}`);

  if (loaded >= targetWithBuffer) {
    console.log('👍 Already at/above prefund target — no action.');
    return;
  }

  const shortfall = targetWithBuffer - loaded;
  console.log(`💸 Prefunding ${shortfall} atomic units to reach target…`);
  await irys.fund(shortfall.toString());
  await waitUntilBalanceAtLeast(irys, targetWithBuffer);
  console.log('✅ Prefund successful.');
}

/* ---------------------------- helpers ---------------------------- */

async function getLoaded(irys) {
  // Prefer "loaded/prepaid" balance if available
  const val =
    typeof irys.getLoadedBalance === 'function'
      ? await irys.getLoadedBalance()
      : await irys.getBalance();
  return BigInt(String(val));
}

async function waitUntilBalanceAtLeast(irys, min, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  // Small poll to let the node reflect the newly funded amount
  while (Date.now() < deadline) {
    const now = await getLoaded(irys);
    if (now >= min) return;
    await new Promise((r) => setTimeout(r, 120));
  }
}
