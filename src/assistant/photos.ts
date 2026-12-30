import { CERT_LIMITS } from './certificates-shared';
import { LIMITS } from './shared';

/*
  Photos are made smaller in the browser before anything is uploaded:
    full  - longest side up to 2000px, published on the site
    small - longest side up to 1568px, sent to Claude (it doesn't look closer)
  WebP where the browser can make it, otherwise JPEG (iPhone Safari can't
  make WebP).
*/

export interface Photo {
  id: string;
  name: string;
  full: Blob;
  small: Blob;
}

export class PhotoFormatError extends Error {}

async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // browsers apply the camera's rotation (EXIF) when drawing
    return img;
  } finally {
    // Safe: decode() finished, the pixels are loaded.
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function encode(img: HTMLImageElement, maxSide: number, maxBytes = LIMITS.photoBytes): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.85, 0.75, 0.6, 0.45]) {
    // A browser that can't make WebP silently returns PNG instead: then use JPEG.
    let blob = await toBlob(canvas, 'image/webp', quality);
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
    if (blob && blob.size <= maxBytes) return blob;
  }
  throw new PhotoFormatError('too large');
}

export async function processPhoto(file: File): Promise<Photo> {
  let img: HTMLImageElement;
  try {
    img = await loadImage(file);
  } catch {
    throw new PhotoFormatError(file.name); // e.g. HEIC on Android
  }
  const [full, small] = await Promise.all([encode(img, LIMITS.fullPx), encode(img, LIMITS.claudePx)]);
  return { id: crypto.randomUUID(), name: file.name, full, small };
}

/** One photo for a certificate (longest side up to 2000px, small enough for its database). */
export async function certificatePhoto(file: Blob, name: string): Promise<Blob> {
  let img: HTMLImageElement;
  try {
    img = await loadImage(file);
  } catch {
    throw new PhotoFormatError(name);
  }
  return encode(img, LIMITS.fullPx, CERT_LIMITS.photoBytes);
}

/** Base64 without the "data:...;base64," prefix. */
export function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
