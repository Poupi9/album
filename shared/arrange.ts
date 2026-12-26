import { dayOf } from './days.ts';
import type { Slot } from './order.ts';
import type { Photo } from './types.ts';

/** En dessous, il n'y a pas assez de repères pour comparer. */
const MIN_DATED = 10;
const NEIGHBOURS = 5;
/** Réglés sur un vrai voyage de 691 photos : mieux vaut laisser une photo que mal la ranger. */
const MIN_LIKENESS = 0.5;
const MIN_CERTAINTY = 0.95;
const SHARPNESS = 15;

/** Un octet par nombre : seule la direction compte, pas la longueur. */
export function encodeVector(vector: number[]): string {
  const scale = 127 / Math.max(...vector.map(Math.abs), Number.MIN_VALUE);
  return btoa(String.fromCharCode(...vector.map((value) => Math.round(value * scale) & 0xff)));
}

export const decodeVector = (text: string): number[] =>
  Array.from(atob(text), (char) => (char.charCodeAt(0) << 24) >> 24);

function normalize(vector: number[]): number[] {
  const length = Math.hypot(...vector) || 1;
  return vector.map((value) => value / length);
}

/** Sans date fiable, et pas encore rangée : elle attend en bas de l'album. */
export const isUnplaced = (photo: Pick<Photo, 'takenAtSource' | 'aiPlaced'>): boolean =>
  photo.takenAtSource === 'file' && !photo.aiPlaced;

/** Place chaque photo sans date après la photo datée qui montre la même scène. */
export function arrange(photos: Photo[], vectors: ReadonlyMap<string, number[]>): Slot[] {
  const known = photos.flatMap((photo) => {
    const vector = vectors.get(photo.id);
    return vector ? [{ photo, vector: normalize(vector) }] : [];
  });
  // Ce que toutes les photos du voyage ont en commun n'aide pas à les distinguer.
  const mean = known[0]?.vector.map(
    (_, i) => known.reduce((sum, { vector }) => sum + vector[i]!, 0) / known.length,
  );
  if (!mean) return [];
  const scenes = known.map(({ photo, vector }) => ({
    photo,
    vector: normalize(vector.map((value, i) => value - mean[i]!)),
  }));
  const dated = scenes.filter(
    ({ photo }) => photo.takenAtSource === 'exif' || photo.takenAtSource === 'manual',
  );
  if (dated.length < MIN_DATED) return [];

  return scenes.flatMap(({ photo, vector }) => {
    if (!isUnplaced(photo)) return [];
    const nearest = dated
      .map((other) => ({
        sortAt: other.photo.sortAt,
        likeness: other.vector.reduce((sum, value, i) => sum + value * vector[i]!, 0),
      }))
      .sort((a, b) => b.likeness - a.likeness)
      .slice(0, NEIGHBOURS);
    const best = nearest[0]!;
    const weight = (list: typeof nearest) =>
      list.reduce((sum, { likeness }) => sum + Math.exp(likeness * SHARPNESS), 0);
    const day = dayOf(best.sortAt);
    const certainty = weight(nearest.filter(({ sortAt }) => dayOf(sortAt) === day)) / weight(nearest);
    if (best.likeness < MIN_LIKENESS || certainty < MIN_CERTAINTY) return [];
    return [{ id: photo.id, sortAt: best.sortAt + 1 }];
  });
}
