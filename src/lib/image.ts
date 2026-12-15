import { supabase, STORAGE_BUCKET } from './supabase';

/**
 * Downscale + re-encode a phone photo before upload (a 12MP camera shot is
 * ~4MB; this makes it ~200KB) so uploads are fast on mobile data and the
 * storefront loads quickly. Also strips EXIF (incl. GPS) as a side effect.
 */
export async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', quality));
  if (blob && blob.type === 'image/webp') return blob;
  return (await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality))) ?? file;
}

export async function uploadProductImage(file: File, folder: string): Promise<string> {
  const blob = await compressImage(file);
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
  const path = `products/${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, blob, {
    contentType: blob.type || 'image/jpeg',
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw error;
  return supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Best-effort delete of an image we host (ignores external URLs). */
export async function deleteProductImage(url: string) {
  const marker = `/storage/v1/object/public/${STORAGE_BUCKET}/`;
  const i = url.indexOf(marker);
  if (i < 0) return;
  await supabase.storage.from(STORAGE_BUCKET).remove([decodeURIComponent(url.slice(i + marker.length))]);
}
