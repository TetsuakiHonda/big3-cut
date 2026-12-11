import { db } from '../db/schema';

function toJpeg(source: CanvasImageSource, w: number, h: number, quality: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d')!.drawImage(source, 0, 0, w, h);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/jpeg', quality));
}

function naturalSize(file: File): Promise<{ w: number; h: number }> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { res({ w: img.naturalWidth, h: img.naturalHeight }); URL.revokeObjectURL(url); };
    img.onerror = (e) => { URL.revokeObjectURL(url); rej(e); };
    img.src = url;
  });
}

const fit = (w: number, h: number, max: number) => {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
};

/** Compress a camera photo (long side 1280px, JPEG 0.7) + 240px thumbnail and store it. */
export async function savePhoto(file: File): Promise<number> {
  const { w, h } = await naturalSize(file); // respects EXIF orientation
  const big = fit(w, h, 1280);
  // decode directly at the target size to stay within iOS canvas memory limits
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { resizeWidth: big.w, resizeHeight: big.h, resizeQuality: 'high' });
  } catch {
    bitmap = await createImageBitmap(file);
  }
  const full = await toJpeg(bitmap, big.w, big.h, 0.7);
  const small = fit(big.w, big.h, 240);
  const thumb = await toJpeg(bitmap, small.w, small.h, 0.6);
  bitmap.close();
  return (await db.photos.add({ full, thumb, createdAt: Date.now() })) as number;
}
