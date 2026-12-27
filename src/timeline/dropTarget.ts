export type Side = 'before' | 'after';

const EDGE = 80;
const MAX_SPEED = 1.1;

export const dropSide = (rect: { left: number; width: number }, x: number): Side =>
  x < rect.left + rect.width / 2 ? 'before' : 'after';

/** La photo la plus proche du doigt, pour les espaces vides en bout de rangée. */
export function nearestIndex(
  rects: { left: number; top: number; right: number; bottom: number }[],
  x: number,
  y: number,
): number {
  let best = -1;
  let bestDistance = Infinity;
  rects.forEach((rect, i) => {
    const dx = Math.max(rect.left - x, 0, x - rect.right);
    const dy = Math.max(rect.top - y, 0, y - rect.bottom);
    // Changer de rangée coûte plus cher que se décaler dans la rangée.
    const distance = dx + dy * 10;
    if (distance < bestDistance) [best, bestDistance] = [i, distance];
  });
  return best;
}

/** Vrai si poser les photos là les laisse à leur place dans la journée. */
export function isSameSpot(day: string[], movedIds: string[], anchorId: string, side: Side): boolean {
  const moved = new Set(movedIds);
  if (moved.has(anchorId)) return true;
  if (!movedIds.every((id) => day.includes(id))) return false;
  const after = day.filter((id) => !moved.has(id));
  after.splice(after.indexOf(anchorId) + Number(side === 'after'), 0, ...movedIds);
  return after.every((id, i) => id === day[i]);
}

/** Pixels à faire défiler par milliseconde quand le doigt approche d'un bord. */
export function scrollSpeed(y: number, height: number): number {
  const top = Math.min(1, Math.max(0, (EDGE - y) / EDGE));
  const bottom = Math.min(1, Math.max(0, (y - (height - EDGE)) / EDGE));
  return (bottom - top) * MAX_SPEED;
}
