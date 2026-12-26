import { expect, test } from 'vitest';
import { candidates, looksSame, pickDuplicates } from '../../shared/duplicates.ts';
import type { Photo } from '../../shared/types.ts';

const photo = (id: string, extra: Partial<Photo> = {}) =>
  ({
    id, phash: '0123456789abcdef', width: 1200, height: 1600, sortAt: 0,
    takenAtSource: 'file', aiPlaced: 0, keptApart: 0, ...extra,
  }) as Photo;

test('ne compare que les photos dont les empreintes et le format sont proches', () => {
  const a = photo('a');
  expect(candidates([a, photo('b', { phash: '0123456789abcdee', width: 1875, height: 2500 })])).toEqual([['a', 'b']]);
  expect(candidates([a, photo('b', { phash: 'fedcba9876543210' })])).toEqual([]);
  expect(candidates([a, photo('b', { width: 1600, height: 1200 })])).toEqual([]);
});

test("deux photos qui ont leur heure sont comparées si elle est la même, quelle que soit l'empreinte", () => {
  const exif = (id: string, takenAt: number, phash: string) => photo(id, { takenAtSource: 'exif', takenAt, phash });
  const a = exif('a', 10_000, '0123456789abcdef');
  expect(candidates([a, exif('b', 11_000, 'fedcba9876543210')])).toEqual([['a', 'b']]);
  expect(candidates([a, exif('b', 17_000, '0123456789abcdef')])).toEqual([]);
});

test("une photo restaurée après avoir été prise pour un doublon n'est plus comparée", () => {
  expect(candidates([photo('a'), photo('b', { keptApart: 1 })])).toEqual([]);
});

test('une recompression est la même image, une autre prise ne l’est pas', () => {
  const image = Array.from({ length: 1024 }, (_, i) => 128 + 90 * Math.sin(i / 7));
  expect(looksSame(image, image.map((value, i) => value + (i % 3) - 1))).toBe(true);
  expect(looksSame(image, image.map((value, i) => (i < 60 ? 20 : value)))).toBe(false);
});

test('deux images unies ne sont identiques que si leur teinte est la même', () => {
  const flat = (value: number) => Array<number>(1024).fill(value);
  expect(looksSame(flat(10), flat(10))).toBe(true);
  expect(looksSame(flat(10), flat(200))).toBe(false);
});

test("garde la photo qui a sa date, puis la plus grande", () => {
  const small = photo('petite', { takenAtSource: 'exif', width: 900, height: 1200 });
  const big = photo('grande', { width: 1875, height: 2500 });
  const medium = photo('moyenne');
  expect(pickDuplicates([medium, big, small], [['moyenne', 'grande'], ['petite', 'grande']])).toEqual([
    { keep: 'petite', remove: 'grande' },
  ]);
  expect(pickDuplicates([medium, big], [['moyenne', 'grande']])).toEqual([
    { keep: 'grande', remove: 'moyenne' },
  ]);
});

test('sur trois copies, une seule reste', () => {
  const picked = pickDuplicates([photo('a'), photo('b'), photo('c')], [['a', 'b'], ['b', 'c'], ['a', 'c']]);
  expect(picked).toEqual([{ keep: 'a', remove: 'b' }, { keep: 'a', remove: 'c' }]);
});
