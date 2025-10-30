/**
 * Small helper to sleep for a given time.
 */
function delay(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

/**
 * Compute Irys + Arweave gateway URLs from a tx id.
 */
export function toIrysUrls(id) {
  return {
    irysUrl: `https://gateway.irys.xyz/${id}`,
    arweaveUrl: `https://arweave.net/${id}`,
  };
}

/**
 * Decide if an error is worth retrying.
 */
function isRetryable(err) {
  const status = err?.status ?? err?.response?.status;
  if (status === 429 || status === 502 || status === 503 || status === 504) return true;

  const msg = (err?.message || String(err || '')).toLowerCase();
  return [
    'rate limit',
    'timeout',
    'timed out',
    'network',
    'socket',
    'econnreset',
    'etimedout',
    'temporary',
    'try again',
    'blockhash not found',
  ].some((s) => msg.includes(s));
}

/**
 * Wrap a promise with a timeout.
 */
async function withTimeout(promise, timeoutMs) {
  if (!timeoutMs) return promise;
  let timer;
  const timeoutPromise = new Promise((_, rej) => {
    timer = setTimeout(() => rej(new Error(`Operation timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    const result = await Promise.race([promise, timeoutPromise]);
    return result;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Upload a buffer to Irys with robust retry, backoff + jitter.
 *
 * Returns: { id, irysUrl, arweaveUrl }
 */
export async function uploadWithRetry(irys, data, opts = {}) {
  const {
    attempts = 3,
    baseDelayMs = 600,
    maxDelayMs = 5000,
    contentType = 'image/png',
    extraTags = [],
    timeoutMs,
  } = opts;

  let lastErr;
  const tags = [{ name: 'Content-Type', value: contentType }, ...extraTags];

  for (let i = 0; i < attempts; i++) {
    try {
      console.log(`⬆️  Upload attempt ${i + 1}/${attempts} (${data?.length ?? 0} bytes)`);
      const { id } = await withTimeout(irys.upload(data, { tags }), timeoutMs);
      const { irysUrl, arweaveUrl } = toIrysUrls(id);
      console.log(`✅ Upload success (tx: ${id})`);
      return { id, irysUrl, arweaveUrl };
    } catch (err) {
      lastErr = err;
      const retryable = isRetryable(err);
      const isLast = i === attempts - 1;

      console.warn(`⚠️ Upload failed on attempt ${i + 1}: ${err?.message || err}`);
      if (!retryable || isLast) {
        console.error('💥 Upload aborted (no more retries or non-retryable error).');
        throw err;
      }

      const backoff = Math.min(baseDelayMs * 2 ** i, maxDelayMs);
      const jitter = Math.floor(Math.random() * Math.ceil(backoff * 0.25));
      const wait = backoff + jitter;
      console.warn(`🟡 Retrying in ${wait}ms…`);
      await delay(wait);
    }
  }
  throw lastErr ?? new Error('Upload failed for unknown reasons.');
}

/**
 * Convenience wrapper.
 */
export async function uploadBuffer(irys, data, mime = 'application/octet-stream', tags = [], attempts = 3) {
  return uploadWithRetry(irys, data, {
    attempts,
    contentType: mime,
    extraTags: tags,
  });
}
