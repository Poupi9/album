import { byOrder, type Slot } from '../shared/order.ts';
import type { Photo, Vote } from '../shared/types.ts';

/** Le jour vient du nom du fichier ou de l'IA : il peut être faux. */
export const isUncertain = (photo: Photo): boolean =>
  photo.takenAtSource === 'filename' || photo.aiPlaced === 1;

/** Change mon vote dans la liste affichée, sans attendre le serveur. */
export function applyVote(photos: Photo[], photoId: string, value: Vote | null): Photo[] {
  return photos.map((photo) => {
    if (photo.id !== photoId) return photo;
    return {
      ...photo,
      likes: photo.likes - Number(photo.myVote === 1) + Number(value === 1),
      dislikes: photo.dislikes - Number(photo.myVote === -1) + Number(value === -1),
      myVote: value,
    };
  });
}

export function applyMove(photos: Photo[], movedIds: string[], changed: Slot[]): Photo[] {
  const positions = new Map(changed.map((slot) => [slot.id, slot.sortAt]));
  const moved = new Set(movedIds);
  return photos
    .map((photo) => {
      const sortAt = positions.get(photo.id);
      if (sortAt === undefined) return photo;
      return moved.has(photo.id)
        ? { ...photo, sortAt, takenAtSource: 'manual' as const, aiPlaced: 0 as const }
        : { ...photo, sortAt };
    })
    .sort(byOrder);
}
