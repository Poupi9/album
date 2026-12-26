import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { candidates, type Duplicate, looksSame, type Pair, pickDuplicates } from '../shared/duplicates.ts';
import type { Photo } from '../shared/types.ts';
import { api } from './api.ts';
import { fetchPhotos, messageOf, photoUrl, refreshAlbum, refreshTrash } from './data.ts';
import { count } from './format.ts';

const SIDE = 32;
const PARALLEL = 6;

const grays = new Map<string, Promise<number[]>>();

async function readGray(thumbKey: string): Promise<number[]> {
  const response = await fetch(photoUrl(thumbKey));
  if (!response.ok) throw new Error('Une image manque.');
  const bitmap = await createImageBitmap(await response.blob());
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, SIDE, SIDE);
  bitmap.close();
  const { data } = context.getImageData(0, 0, SIDE, SIDE);
  return Array.from(
    { length: SIDE * SIDE },
    (_, i) => 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!,
  );
}

function grayOf(thumbKey: string): Promise<number[]> {
  let gray = grays.get(thumbKey);
  if (!gray) {
    gray = readGray(thumbKey);
    grays.set(thumbKey, gray);
    gray.catch(() => grays.delete(thumbKey));
  }
  return gray;
}

async function findPairs(photos: Photo[]): Promise<Pair[]> {
  const thumbs = new Map(photos.map((photo) => [photo.id, photo.thumbKey]));
  const waiting = candidates(photos);
  const same: Pair[] = [];
  const work = async () => {
    for (let pair = waiting.pop(); pair; pair = waiting.pop()) {
      const [a, b] = await Promise.all(pair.map((id) => grayOf(thumbs.get(id)!)));
      if (looksSame(a!, b!)) same.push(pair);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, work));
  return same;
}

const NONE: Pair[] = [];

/** Les copies à supprimer parmi les photos affichées. */
export function useDuplicates(albumId: string, photos: Photo[]): Duplicate[] {
  // Un vote change la liste mais pas les images : inutile de tout recomparer.
  const compared = useMemo(
    () => photos.filter((photo) => !photo.keptApart).map((photo) => photo.id).sort().join(),
    [photos],
  );
  const { data: pairs = NONE } = useQuery({
    queryKey: ['duplicates', albumId, compared],
    queryFn: () => findPairs(photos),
    staleTime: Infinity,
    gcTime: 0,
  });
  return useMemo(() => pickDuplicates(photos, pairs), [photos, pairs]);
}

async function restoreDuplicates(albumId: string, ids: string[]): Promise<void> {
  try {
    await api.post(`/albums/${albumId}/photos/duplicates/restore`, { ids });
    await Promise.all([refreshAlbum(albumId), refreshTrash(albumId)]);
  } catch (error) {
    toast.error('Les photos ne sont pas revenues', { description: messageOf(error) });
  }
}

/** Met les copies à la corbeille. Leurs votes et souvenirs passent sur la photo gardée. */
export async function removeDuplicates(albumId: string): Promise<void> {
  try {
    const photos = await fetchPhotos(albumId);
    const pairs = pickDuplicates(photos, await findPairs(photos));
    if (pairs.length === 0) return;
    const { removed } = await api.post<{ removed: string[] }>(
      `/albums/${albumId}/photos/duplicates`,
      { pairs },
    );
    await Promise.all([refreshAlbum(albumId), refreshTrash(albumId)]);
    if (removed.length === 0) return;
    toast(count(removed.length, 'doublon supprimé', 'doublons supprimés'), {
      description: 'La meilleure version de chaque photo est gardée.',
      duration: 10_000,
      action: { label: 'Annuler', onClick: () => void restoreDuplicates(albumId, removed) },
    });
  } catch (error) {
    toast.error("Les doublons n'ont pas été supprimés", { description: messageOf(error) });
  }
}
