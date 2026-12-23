import { DHASH_HEIGHT, DHASH_WIDTH, dhash } from './dhash.ts';

const ALBUM_SIDE = 2500;
const THUMB_SIDE = 512;

export interface PreparedImage {
  album: Blob;
  thumb: Blob;
  width: number;
  height: number;
  phash: string;
}

const PHOTO_NAME = /\.(jpe?g|png|webp|heic|heif|avif)$/i;
const HEIC_NAME = /\.(heic|heif)$/i;

/** Beaucoup de navigateurs ne donnent pas de type aux HEIC : on regarde le nom. */
export function isPhoto(file: File): boolean {
  // « ._photo.jpg » : fichier caché que macOS ajoute sur les disques externes.
  return PHOTO_NAME.test(file.name) && !file.name.startsWith('.') && !file.type.startsWith('video/');
}

export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (error) {
    if (!HEIC_NAME.test(file.name) && !/hei[cf]/.test(file.type)) throw error;
    // Chrome et Firefox ne lisent pas les photos d'iPhone. Le convertisseur est
    // lourd : on ne le charge que si une telle photo se présente.
    const { heicTo } = await import('heic-to');
    return heicTo({ blob: file, type: 'bitmap' });
  }
}

function draw(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('canvas vide'))),
      'image/jpeg',
      quality,
    ),
  );

function fingerprint(source: HTMLCanvasElement): string {
  const { data } = draw(source, DHASH_WIDTH, DHASH_HEIGHT)
    .getContext('2d')!
    .getImageData(0, 0, DHASH_WIDTH, DHASH_HEIGHT);
  const gray = new Uint8Array(DHASH_WIDTH * DHASH_HEIGHT);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!;
  }
  return dhash(gray);
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  const bitmap = await decode(file);
  try {
    const size = fitWithin(bitmap.width, bitmap.height, ALBUM_SIDE);
    const large = draw(bitmap, size.width, size.height);
    const small = fitWithin(size.width, size.height, THUMB_SIDE);
    const thumbCanvas = draw(large, small.width, small.height);
    const [album, thumb] = await Promise.all([toJpeg(large, 0.82), toJpeg(thumbCanvas, 0.78)]);
    const phash = fingerprint(thumbCanvas);
    // Safari iOS ne rend la mémoire des grands canevas que si on les vide.
    large.width = large.height = 0;
    return { album, thumb, ...size, phash };
  } finally {
    bitmap.close();
  }
}
