import { describe, expect, test } from 'vitest';
import { byOrder, placePhoto, type Slot } from '../../shared/order.ts';

const at = (time: string) => Date.parse(`2026-07-15T${time}Z`);
const DAY_START = at('00:00:00.000');
const DAY_END = at('23:59:59.999');

/** L'ordre affiché après le déplacement. */
function order(day: Slot[], changed: Slot[], moved: string): string {
  const slots = new Map(day.map((slot) => [slot.id, slot]));
  for (const slot of changed) slots.set(slot.id, slot);
  expect(slots.has(moved)).toBe(true);
  return [...slots.values()].sort(byOrder).map((slot) => slot.id).join('');
}

const spaced: Slot[] = [
  { id: 'a', sortAt: at('09:00:00') },
  { id: 'b', sortAt: at('10:00:00') },
  { id: 'c', sortAt: at('11:00:00') },
];

describe('placePhoto', () => {
  test('entre deux photos, prend le milieu et ne touche à rien d’autre', () => {
    expect(placePhoto(spaced, 'x', 'b', 'before')).toEqual([{ id: 'x', sortAt: at('09:30:00') }]);
    expect(placePhoto(spaced, 'x', 'a', 'after')).toEqual([{ id: 'x', sortAt: at('09:30:00') }]);
  });

  test('déplace une photo à l’intérieur de sa propre journée', () => {
    const changed = placePhoto(spaced, 'c', 'a', 'before');
    expect(order(spaced, changed, 'c')).toBe('cab');
  });

  test('en fin et en début de journée, reste dans la journée', () => {
    expect(placePhoto(spaced, 'x', 'c', 'after')).toEqual([{ id: 'x', sortAt: at('11:00:01') }]);
    expect(placePhoto(spaced, 'x', 'a', 'before')).toEqual([{ id: 'x', sortAt: at('08:59:59') }]);
    const late = [{ id: 'a', sortAt: DAY_END - 300 }];
    expect(placePhoto(late, 'x', 'a', 'after')[0]!.sortAt).toBe(DAY_END);
    const early = [{ id: 'a', sortAt: DAY_START + 300 }];
    expect(placePhoto(early, 'x', 'a', 'before')[0]!.sortAt).toBe(DAY_START);
  });

  test('se glisse entre deux photos prises au même instant (rafale)', () => {
    const burst = ['a', 'b', 'c', 'd'].map((id) => ({ id, sortAt: at('09:00:00') }));
    expect(order(burst, placePhoto(burst, 'x', 'b', 'after'), 'x')).toBe('abxcd');
    expect(order(burst, placePhoto(burst, 'x', 'a', 'before'), 'x')).toBe('xabcd');
    expect(order(burst, placePhoto(burst, 'd', 'b', 'before'), 'd')).toBe('adbc');
    expect(order(burst, placePhoto(burst, 'a', 'c', 'after'), 'a')).toBe('bcad');
  });

  test('reste juste même collée à minuit', () => {
    const midnight = ['a', 'b'].map((id) => ({ id, sortAt: DAY_START }));
    const changed = placePhoto(midnight, 'x', 'a', 'before');
    expect(order(midnight, changed, 'x')).toBe('xab');
    expect(Math.min(...changed.map((slot) => slot.sortAt))).toBeGreaterThanOrEqual(DAY_START);
  });

  test('poser une photo sur elle-même ne change rien', () => {
    expect(placePhoto(spaced, 'a', 'a', 'after')).toEqual([]);
  });

  test('50 insertions au même endroit gardent le bon ordre', () => {
    let day: Slot[] = [
      { id: 'A', sortAt: at('09:00:00') },
      { id: 'Z', sortAt: at('09:00:01') },
    ];
    const expected = ['A'];
    for (let i = 0; i < 50; i++) {
      const id = `n${i}`;
      const changed = placePhoto(day, id, 'Z', 'before');
      const next = new Map([...day, ...changed].map((slot) => [slot.id, slot]));
      day = [...next.values()].sort(byOrder);
      expected.push(id);
    }
    expect(day.map((slot) => slot.id)).toEqual([...expected, 'Z']);
  });
});
