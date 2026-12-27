import { dayBounds, dayOf } from './days.ts';

export interface Slot {
  id: string;
  sortAt: number;
}

/** Le même ordre que la base : la date, puis l'identifiant à égalité. */
export const byOrder = (a: Slot, b: Slot): number =>
  a.sortAt - b.sortAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Pose des photos juste avant ou juste après une autre, dans la journée de
 * celle-ci et dans l'ordre donné. Renvoie seulement les positions qui changent :
 * les photos posées, plus les voisines quand il n'y a pas assez de temps entre elles.
 */
export function placePhotos(
  day: Slot[],
  movedIds: string[],
  anchorId: string,
  side: 'before' | 'after',
): Slot[] {
  const moved = new Set(movedIds);
  if (moved.size === 0 || moved.has(anchorId)) return [];
  const others = day.filter((slot) => !moved.has(slot.id)).sort(byOrder);
  const anchor = others.findIndex((slot) => slot.id === anchorId);
  if (anchor === -1) return [];

  const index = side === 'before' ? anchor : anchor + 1;
  const previous = others[index - 1];
  const next = others[index];
  const [start, end] = dayBounds(dayOf(others[anchor]!.sortAt));
  const stepWithin = (gap: number) => Math.max(1, Math.min(1000, Math.floor(gap / moved.size)));

  let step: number;
  let first: number;
  if (previous && next) {
    step = Math.max(1, Math.floor((next.sortAt - previous.sortAt) / (moved.size + 1)));
    first = previous.sortAt + step;
  } else if (previous) {
    step = stepWithin(end - previous.sortAt);
    first = previous.sortAt + step;
  } else {
    step = stepWithin(next!.sortAt - start);
    first = Math.max(next!.sortAt - step * moved.size, start);
  }
  // Garde la place, avant minuit, pour le groupe et les photos qui le suivent.
  first = Math.min(first, end - (moved.size - 1) * step - (others.length - index));

  const changed: Slot[] = [...moved].map((id, i) => ({ id, sortAt: first + i * step }));
  for (let i = index, floor = changed.at(-1)!.sortAt; i < others.length; i++) {
    if (others[i]!.sortAt > floor) break;
    changed.push({ id: others[i]!.id, sortAt: ++floor });
  }
  // N'arrive que tout près de minuit.
  for (let i = index - 1, ceiling = first; i >= 0; i--) {
    if (others[i]!.sortAt < ceiling) break;
    changed.push({ id: others[i]!.id, sortAt: --ceiling });
  }
  return changed;
}

export const placePhoto = (
  day: Slot[],
  movedId: string,
  anchorId: string,
  side: 'before' | 'after',
): Slot[] => placePhotos(day, [movedId], anchorId, side);

const NOON_MS = 12 * 3_600_000;

/** Pose des photos à la fin d'une journée, qui peut être encore vide. */
export function placeInDay(slots: Slot[], movedIds: string[], day: string): Slot[] {
  const moved = new Set(movedIds);
  const last = slots.filter((slot) => !moved.has(slot.id)).sort(byOrder).at(-1);
  if (last) return placePhotos(slots, movedIds, last.id, 'after');
  const noon = dayBounds(day)[0] + NOON_MS;
  return movedIds.map((id, i) => ({ id, sortAt: noon + i * 1000 }));
}
