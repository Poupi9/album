import type { Photo } from './types.ts';

/**
 * Seuils réglés sur 691 vraies photos : les copies d'une même image ont une
 * corrélation d'au moins 0,9978 et une empreinte à 12 de distance au plus ; la
 * prise différente la plus proche, dans une rafale, a une corrélation de 0,9944.
 */
const MAX_HASH_DISTANCE = 16;
const SAME_MOMENT_MS = 2000;
const MAX_RATIO_GAP = 0.02;
const MIN_CORRELATION = 0.995;
const MAX_MEAN_GAP = 3;

export type Pair = [string, string];
export interface Duplicate {
  keep: string;
  remove: string;
}

function bitCount(value: number): number {
  let n = value - ((value >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return Math.imul((n + (n >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

/**
 * Tri rapide, sans lire les images : `looksSame` tranche ensuite. Quand l'appareil
 * a noté l'heure des deux photos, elle est plus sûre que l'empreinte.
 */
export function candidates(photos: Photo[]): Pair[] {
  const items = photos
    .filter((photo) => !photo.keptApart)
    .map((photo) => ({
      id: photo.id,
      high: parseInt(photo.phash.slice(0, 8), 16),
      low: parseInt(photo.phash.slice(8), 16),
      ratio: photo.width / photo.height,
      moment: photo.takenAtSource === 'exif' ? photo.takenAt : null,
    }));
  const pairs: Pair[] = [];
  items.forEach((a, i) => {
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j]!;
      if (Math.abs(a.ratio / b.ratio - 1) > MAX_RATIO_GAP) continue;
      const close =
        a.moment !== null && b.moment !== null
          ? Math.abs(a.moment - b.moment) <= SAME_MOMENT_MS
          : bitCount(a.high ^ b.high) + bitCount(a.low ^ b.low) <= MAX_HASH_DISTANCE;
      if (close) pairs.push([a.id, b.id]);
    }
  });
  return pairs;
}

/** Compare deux petites images en gris de même taille, point par point. */
export function looksSame(a: number[], b: number[]): boolean {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const [meanA, meanB] = [mean(a), mean(b)];
  let [both, onlyA, onlyB, gap] = [0, 0, 0, 0];
  a.forEach((value, i) => {
    const [da, db] = [value - meanA, b[i]! - meanB];
    both += da * db;
    onlyA += da * da;
    onlyB += db * db;
    gap += Math.abs(value - b[i]!);
  });
  if (gap / a.length > MAX_MEAN_GAP) return false;
  if (onlyA === 0 && onlyB === 0) return true;
  return both / Math.sqrt(onlyA * onlyB) >= MIN_CORRELATION;
}

function dateQuality(photo: Photo): number {
  if (photo.takenAtSource === 'file') return photo.aiPlaced ? 1 : 0;
  return { exif: 4, manual: 3, filename: 2 }[photo.takenAtSource];
}

/** Garde la copie la mieux datée, puis la plus grande. Le même choix pour tout le groupe. */
export function pickDuplicates(photos: Photo[], pairs: Pair[]): Duplicate[] {
  const twins = new Map<string, string[]>();
  for (const [a, b] of pairs) {
    twins.set(a, [...(twins.get(a) ?? []), b]);
    twins.set(b, [...(twins.get(b) ?? []), a]);
  }
  const best = photos
    .filter((photo) => twins.has(photo.id))
    .sort(
      (a, b) =>
        dateQuality(b) - dateQuality(a) ||
        b.width * b.height - a.width * a.height ||
        (a.id < b.id ? -1 : 1),
    );
  const present = new Set(best.map((photo) => photo.id));
  const settled = new Set<string>();
  const picked: Duplicate[] = [];
  for (const { id: keep } of best) {
    if (settled.has(keep)) continue;
    settled.add(keep);
    for (const remove of twins.get(keep)!) {
      if (settled.has(remove) || !present.has(remove)) continue;
      settled.add(remove);
      picked.push({ keep, remove });
    }
  }
  return picked;
}
