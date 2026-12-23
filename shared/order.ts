import { dayBounds, dayOf } from './days.ts';

export interface Slot {
  id: string;
  sortAt: number;
}

/** Le même ordre que la base : la date, puis l'identifiant à égalité. */
export const byOrder = (a: Slot, b: Slot): number =>
  a.sortAt - b.sortAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Pose une photo juste avant ou juste après une autre, dans la journée de
 * celle-ci. Renvoie seulement les positions qui changent : en général une
 * seule, plus les voisines quand elles ont été prises au même instant.
 */
export function placePhoto(
  day: Slot[],
  movedId: string,
  anchorId: string,
  side: 'before' | 'after',
): Slot[] {
  if (movedId === anchorId) return [];
  const others = day.filter((slot) => slot.id !== movedId).sort(byOrder);
  const anchor = others.findIndex((slot) => slot.id === anchorId);
  if (anchor === -1) return [];

  const index = side === 'before' ? anchor : anchor + 1;
  const previous = others[index - 1];
  const next = others[index];
  const [start, end] = dayBounds(dayOf(others[anchor]!.sortAt));

  let target: number;
  if (previous && next) {
    const gap = next.sortAt - previous.sortAt;
    target = previous.sortAt + (gap >= 2 ? Math.floor(gap / 2) : 1);
  } else if (previous) {
    target = Math.min(previous.sortAt + 1000, end);
  } else {
    target = Math.max(next!.sortAt - 1000, start);
  }

  const changed: Slot[] = [{ id: movedId, sortAt: target }];
  for (let i = index, floor = target; i < others.length; i++) {
    if (others[i]!.sortAt > floor) break;
    changed.push({ id: others[i]!.id, sortAt: ++floor });
  }
  // N'arrive que si la voisine est déjà à la dernière milliseconde du jour.
  for (let i = index - 1, ceiling = target; i >= 0; i--) {
    if (others[i]!.sortAt < ceiling) break;
    changed.push({ id: others[i]!.id, sortAt: --ceiling });
  }
  return changed;
}
