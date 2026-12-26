import { expect, test } from 'vitest';
import { arrange, decodeVector, encodeVector } from '../../shared/arrange.ts';
import type { Photo } from '../../shared/types.ts';

const at = (day: number, minute = 0) => Date.UTC(2024, 7, day, 10, minute);
const photo = (id: string, sortAt: number, extra: Partial<Photo> = {}) =>
  ({ id, sortAt, takenAtSource: 'exif', aiPlaced: 0, ...extra }) as Photo;

/** Trois scènes bien distinctes, une par jour ; le dernier nombre varie d'une photo à l'autre. */
const scene = (index: number, noise = 0): number[] => [
  ...[0, 1, 2].map((i) => Number(i === index)),
  noise,
];
const dated = [1, 2, 3].flatMap((day) =>
  [0, 1, 2, 3, 4, 5].map((i) => ({ photo: photo(`${day}-${i}`, at(day, i)), vector: scene(day - 1, i / 100) })),
);
const run = (extra: { photo: Photo; vector: number[] }[], known = dated) => {
  const all = [...known, ...extra];
  return arrange(
    all.map((item) => item.photo),
    new Map(all.map((item) => [item.photo.id, item.vector])),
  );
};
const undated = (vector: number[], extra: Partial<Photo> = {}) => ({
  photo: photo('perdue', at(24), { takenAtSource: 'file', ...extra }),
  vector,
});

test('une photo sans date rejoint la photo de la même scène, juste après elle', () => {
  expect(run([undated(scene(1, 0.03))])).toEqual([{ id: 'perdue', sortAt: at(2, 3) + 1 }]);
});

test("une photo qui ressemble autant à deux jours n'est pas rangée", () => {
  expect(run([undated([0.7, 0.7, 0, 0])])).toEqual([]);
});

test("les photos datées, corrigées à la main ou déjà rangées ne bougent pas", () => {
  expect(run([undated(scene(1), { takenAtSource: 'manual' })])).toEqual([]);
  expect(run([undated(scene(1), { aiPlaced: 1 })])).toEqual([]);
});

test("une photo rangée par l'IA ne sert pas de repère", () => {
  const guessed = dated.map((item) => ({
    ...item,
    photo: { ...item.photo, takenAtSource: 'file' as const, aiPlaced: 1 as const },
  }));
  expect(run([undated(scene(1))], guessed)).toEqual([]);
});

test('sans assez de photos datées, rien ne bouge', () => {
  expect(run([undated(scene(0))], dated.slice(0, 6))).toEqual([]);
});

test("une empreinte garde sa direction après l'enregistrement", () => {
  const vector = [0.5, -0.25, 0.1, 0];
  const back = decodeVector(encodeVector(vector));
  back.forEach((value, i) => expect(value / back[0]!).toBeCloseTo(vector[i]! / 0.5, 1));
});
