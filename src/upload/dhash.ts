export const DHASH_WIDTH = 9;
export const DHASH_HEIGHT = 8;

/**
 * Empreinte visuelle : pour chaque pixel d'une version 9×8 en gris, est-il plus
 * sombre que son voisin de droite ? Deux photos presque identiques donnent
 * presque les mêmes 64 réponses.
 */
export function dhash(gray: Uint8Array): string {
  let hash = '';
  for (let y = 0; y < DHASH_HEIGHT; y++) {
    let byte = 0;
    for (let x = 0; x < DHASH_WIDTH - 1; x++) {
      const i = y * DHASH_WIDTH + x;
      byte = (byte << 1) | (gray[i]! < gray[i + 1]! ? 1 : 0);
    }
    hash += byte.toString(16).padStart(2, '0');
  }
  return hash;
}

/** Nombre de réponses différentes, de 0 (identiques) à 64. */
export function distance(a: string, b: string): number {
  let bits = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  for (; bits > 0n; bits >>= 1n) count += Number(bits & 1n);
  return count;
}
