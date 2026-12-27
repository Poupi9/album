import { expect, test } from 'vitest';
import { settleOn } from '../../src/timeline/scrollTo.ts';

/** Une page où chaque défilement affiche des journées et décale la cible. */
function page(shifts: number[]) {
  let offset = 1000;
  return {
    scroll: () => (offset = shifts.shift() ?? 0),
    offset: () => offset,
    nextFrame: () => Promise.resolve(),
  };
}

test('recommence tant que la journée visée bouge', async () => {
  const moving = page([550, 80, 0, 0]);
  await settleOn(moving);
  expect(moving.offset()).toBe(0);
});

test('abandonne au lieu de tourner sans fin', async () => {
  let calls = 0;
  await settleOn({ scroll: () => calls++, offset: () => calls * 100, nextFrame: () => Promise.resolve() });
  expect(calls).toBeLessThan(40);
});
