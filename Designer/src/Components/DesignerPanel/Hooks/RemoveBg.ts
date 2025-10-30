// RemoveBg.ts
// ============================================================================
// Photoroom background removal utilities + a tiny stateful helper hook.
// ============================================================================

// ============================================================================
// Constants
// ============================================================================
const PHOTOROOM_PUBLIC_SANDBOX_KEY =
  'sk_pr_default_...'; // public sandbox key - ADD YOUR OWN FOR PRODUCTION USE

// ============================================================================
// API: Remove background via Photoroom
// - Accepts an image URL
// - Uploads the image blob to Photoroom's /segment endpoint
// - Returns an object URL to the processed PNG
// ============================================================================
export async function removeBgWithPhotoroom(imageUrl: string): Promise<string> {
  // Fetch source image (as blob)
  const imageRes = await fetch(imageUrl, { mode: 'cors' });
  if (!imageRes.ok) throw new Error('Failed to fetch image. CORS?');
  const imageBlob = await imageRes.blob();

  // Build multipart payload
  const formData = new FormData();
  formData.append('image_file', imageBlob, 'image.png');

  // Call Photoroom
  const res = await fetch('https://sdk.photoroom.com/v1/segment', {
    method: 'POST',
    headers: {
      'x-api-key': PHOTOROOM_PUBLIC_SANDBOX_KEY,
      Accept: 'image/png',
    },
    body: formData,
  });

  // Handle errors
  if (!res.ok) {
    const errorText = await res.text();
    throw new Error('Failed to remove background: ' + errorText);
  }

  // Return object URL for the resulting PNG
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

// ============================================================================
// Hook: useRemoveBg
// - Minimal stateful helper so UI can show spinner/disable
// - Ensures only one in-flight remove call at a time
// ============================================================================
export function useRemoveBg() {
  let busy = false;

  const run = async (imageUrl: string) => {
    if (busy) return null;
    busy = true;
    try {
      const out = await removeBgWithPhotoroom(imageUrl);
      return out;
    } finally {
      busy = false;
    }
  };

  return { runBusyRemove: run };
}
