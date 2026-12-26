import { skipToken, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { arrange, decodeVector, isUnplaced } from '../shared/arrange.ts';
import type { Photo } from '../shared/types.ts';
import { api } from './api.ts';
import { fetchPhotos, messageOf, queryClient, refreshPhotos } from './data.ts';
import { count } from './format.ts';

const BATCH = 8;
const PARALLEL = 3;

interface Progress {
  done: number;
  total: number;
}
type Vectors = { vectors: { id: string; vector: string }[] };

const progressKey = (albumId: string) => ['arranging', albumId] as const;

/** null quand aucun rangement n'est en cours. */
export const useArranging = (albumId: string): Progress | null =>
  useQuery<Progress | null>({
    queryKey: progressKey(albumId),
    queryFn: skipToken,
    initialData: null,
    staleTime: Infinity,
  }).data ?? null;

async function readVectors(
  albumId: string,
  photos: Photo[],
  onProgress: (progress: Progress) => void,
): Promise<Map<string, number[]>> {
  const path = `/albums/${albumId}/photos/vectors`;
  const vectors = new Map<string, number[]>();
  const keep = (rows: Vectors['vectors']) => {
    for (const { id, vector } of rows) vectors.set(id, decodeVector(vector));
    onProgress({ done: vectors.size, total: photos.length });
  };
  keep((await api.get<Vectors>(path)).vectors);
  const missing = photos.filter((photo) => !vectors.has(photo.id)).map((photo) => photo.id);
  const work = async () => {
    for (let ids = missing.splice(0, BATCH); ids.length > 0; ids = missing.splice(0, BATCH)) {
      keep((await api.post<Vectors>(path, { ids })).vectors);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, work));
  return vectors;
}

export async function undoArrange(albumId: string): Promise<void> {
  try {
    await api.del(`/albums/${albumId}/photos/arrange`);
    await refreshPhotos(albumId);
  } catch (error) {
    toast.error("Le rangement n'a pas été annulé", { description: messageOf(error) });
  }
}

/** Range les photos sans date que l'IA reconnaît. Les autres restent en bas de l'album. */
export async function arrangePhotos(albumId: string): Promise<void> {
  const key = progressKey(albumId);
  if (queryClient.getQueryData(key)) return;
  const show = (progress: Progress | null) => queryClient.setQueryData(key, progress);
  show({ done: 0, total: 0 });
  try {
    const photos = await fetchPhotos(albumId);
    if (!photos.some(isUnplaced)) return;
    const placements = arrange(photos, await readVectors(albumId, photos, show));
    const { placed } =
      placements.length > 0
        ? await api.post<{ placed: number }>(`/albums/${albumId}/photos/arrange`, { placements })
        : { placed: 0 };
    if (placed === 0) {
      toast("L'IA n'a reconnu aucune autre photo", {
        description: 'Date quelques photos à la main, puis relance : elles lui serviront de repères.',
      });
      return;
    }
    await refreshPhotos(albumId);
    toast(`${count(placed, 'photo rangée', 'photos rangées')} par l'IA`, {
      duration: 10_000,
      action: { label: 'Annuler', onClick: () => void undoArrange(albumId) },
    });
  } catch (error) {
    toast.error("Le rangement s'est arrêté", { description: messageOf(error) });
  } finally {
    show(null);
  }
}
