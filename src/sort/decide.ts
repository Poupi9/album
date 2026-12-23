import type { Vote } from '../../shared/types.ts';

/** Vitesse (px/s) à partir de laquelle un geste court compte. */
const FLICK = 500;
const HORIZONTAL_SHARE = 0.35;
const DOWN_SHARE = 0.25;

/** Droite : j'aime. Gauche : je n'aime pas. Bas : neutre. null : rien n'est décidé. */
export function decide(gesture: {
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
}): Vote | null {
  const horizontal = Math.abs(gesture.dx) >= Math.abs(gesture.dy);
  const distance = horizontal ? gesture.dx : gesture.dy;
  const speed = horizontal ? gesture.vx : gesture.vy;
  const threshold = horizontal ? gesture.width * HORIZONTAL_SHARE : gesture.height * DOWN_SHARE;
  const direction = Math.sign(distance);
  const forward = speed * direction;

  if (direction === 0 || forward <= -FLICK) return null;
  if (Math.abs(distance) < threshold && forward < FLICK) return null;
  if (horizontal) return direction > 0 ? 1 : -1;
  return direction > 0 ? 0 : null;
}

const KEYS: Record<string, Vote> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 0 };

/** Une touche gardée enfoncée donnerait un avis sur des photos à peine vues. */
export const voteForKey = ({ key, repeat }: { key: string; repeat: boolean }): Vote | null =>
  repeat ? null : (KEYS[key] ?? null);
