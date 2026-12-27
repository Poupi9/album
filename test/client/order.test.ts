import { describe, expect, test } from 'vitest';
import { dayOf } from '../../shared/days.ts';
import { byOrder, placeInDay, placePhoto, placePhotos, type Slot } from '../../shared/order.ts';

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

describe('placePhotos', () => {
  const after = (day: Slot[], changed: Slot[]) =>
    [...new Map([...day, ...changed].map((slot) => [slot.id, slot])).values()].sort(byOrder);
  const ids = (slots: Slot[]) => slots.map((slot) => slot.id).join('');

  test('pose tout le groupe au même endroit, dans son ordre', () => {
    const changed = placePhotos(spaced, ['z', 'y', 'x'], 'b', 'before');
    expect(ids(after(spaced, changed))).toBe('azyxbc');
    expect(changed.map((slot) => slot.id).sort()).toEqual(['x', 'y', 'z']);
  });

  test('rassemble des photos éparpillées de la même journée', () => {
    expect(ids(after(spaced, placePhotos(spaced, ['a', 'c'], 'b', 'after')))).toBe('bac');
  });

  test('se glisse dans une rafale sans en changer l’ordre', () => {
    const burst = ['a', 'b', 'c', 'd'].map((id) => ({ id, sortAt: at('09:00:00') }));
    expect(ids(after(burst, placePhotos(burst, ['z', 'y', 'x'], 'b', 'after')))).toBe('abzyxcd');
  });

  test.each([
    ['à la fin', DAY_END - 1, 'after'],
    ['au début', DAY_START + 1, 'before'],
    ['avant une photo de minuit moins une', DAY_END, 'before'],
    ['après une photo de minuit', DAY_START, 'after'],
  ] as const)('200 photos posées %s restent dans la journée', (_, sortAt, side) => {
    const day = [{ id: 'a', sortAt }];
    const moved = Array.from({ length: 200 }, (_, i) => `m${String(199 - i).padStart(3, '0')}`);
    const result = after(day, placePhotos(day, moved, 'a', side));
    expect(result.map((slot) => slot.id)).toEqual(side === 'after' ? ['a', ...moved] : [...moved, 'a']);
    expect(result[0]!.sortAt).toBeGreaterThanOrEqual(DAY_START);
    expect(result.at(-1)!.sortAt).toBeLessThanOrEqual(DAY_END);
  });

  test('entre deux photos collées à la fin du jour, rien ne déborde', () => {
    const day = [{ id: 'a', sortAt: DAY_END - 1 }, { id: 'b', sortAt: DAY_END }];
    const result = after(day, placePhotos(day, ['z', 'y', 'x'], 'a', 'after'));
    expect(ids(result)).toBe('azyxb');
    expect(result.at(-1)!.sortAt).toBeLessThanOrEqual(DAY_END);
  });

  test('poser le groupe sur une de ses photos ne change rien', () => {
    expect(placePhotos(spaced, ['a', 'b'], 'b', 'after')).toEqual([]);
  });
});

describe('placeInDay', () => {
  const noon = Date.UTC(2026, 6, 15, 12);

  test('pose à la suite de la dernière photo', () => {
    const day = [{ id: 'a', sortAt: noon }];
    const changed = placeInDay(day, ['x', 'y'], '2026-07-15');
    expect(changed.map(({ id }) => id)).toEqual(['x', 'y']);
    expect(changed[0]!.sortAt).toBeGreaterThan(noon);
    expect(changed[1]!.sortAt).toBeGreaterThan(changed[0]!.sortAt);
  });

  test('une journée vide commence à midi, et rien ne déborde sur le lendemain', () => {
    const ids = Array.from({ length: 5000 }, (_, i) => `p${i}`);
    const changed = placeInDay([], ids, '2026-07-15');
    expect(changed[0]!.sortAt).toBe(noon);
    expect(new Set(changed.map(({ sortAt }) => dayOf(sortAt)))).toEqual(new Set(['2026-07-15']));
    expect(placeInDay([], [], '2026-07-15')).toEqual([]);
  });
});
