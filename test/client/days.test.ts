import { expect, test } from 'vitest';
import { dayBounds, dayOf, formatDay, groupByDay, sampleOf, withNoteDays } from '../../shared/days.ts';

test("dayOf lit l'heure locale de la photo, pas celle de la machine", () => {
  // Les tests tournent avec le fuseau de Tokyo : 23 h 30 ne doit pas passer au lendemain.
  expect(dayOf(Date.UTC(2026, 6, 15, 23, 30))).toBe('2026-07-15');
  expect(dayOf(Date.UTC(2026, 6, 15, 0, 0))).toBe('2026-07-15');
});

test('dayBounds encadre la journée', () => {
  expect(dayBounds('2026-07-15')).toEqual([
    Date.parse('2026-07-15T00:00:00.000Z'),
    Date.parse('2026-07-15T23:59:59.999Z'),
  ]);
});

test('groupByDay range par jour sans changer l’ordre des photos', () => {
  const photo = (id: string, day: number, hour: number) => ({ id, sortAt: Date.UTC(2026, 6, day, hour) });
  const [a, b, c] = [photo('a', 14, 23), photo('b', 15, 0), photo('c', 15, 9)];
  expect(groupByDay([a, b, c])).toEqual([
    { day: '2026-07-14', photos: [a] },
    { day: '2026-07-15', photos: [b, c] },
  ]);
  expect(groupByDay([])).toEqual([]);
});

test('formatDay écrit la date en français', () => {
  expect(formatDay('2026-07-15')).toBe('mercredi 15 juillet 2026');
});

test('un souvenir reste visible quand sa journée n’a plus de photo', () => {
  const days = groupByDay([
    { id: 'a', sortAt: Date.UTC(2026, 6, 12, 9) },
    { id: 'c', sortAt: Date.UTC(2026, 6, 14, 9) },
  ]);
  const result = withNoteDays(days, ['2026-07-15', '2026-07-13', '2026-07-12', '2026-07-13']);
  expect(result.map(({ day, photos }) => [day, photos.length])).toEqual([
    ['2026-07-12', 1],
    ['2026-07-13', 0],
    ['2026-07-14', 1],
    ['2026-07-15', 0],
  ]);
});

test('sampleOf montre des photos réparties dans la journée', () => {
  expect(sampleOf([1, 2, 3, 4, 5, 6, 7, 8, 9], 3)).toEqual([1, 5, 9]);
  expect(sampleOf([1, 2], 3)).toEqual([1, 2]);
  expect(sampleOf([], 3)).toEqual([]);
});
