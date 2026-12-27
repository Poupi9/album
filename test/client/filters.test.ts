import { expect, test } from 'vitest';
import type { Photo } from '../../shared/types.ts';
import { filterPhotos } from '../../src/timeline/filters.ts';

const photo = (id: string, extra: Partial<Photo> = {}) =>
  ({ id, uploaderId: 'papa', likes: 0, dislikes: 0, commentCount: 0, aiPlaced: 0, takenAtSource: 'exif', ...extra }) as Photo;

const photos = [
  photo('a', { likes: 2, dislikes: 1 }),
  photo('b', { likes: 1, dislikes: 1, uploaderId: 'lea' }),
  photo('c', { commentCount: 1 }),
  photo('d', { aiPlaced: 1, takenAtSource: 'file' }),
];
const ids = (filter: Parameters<typeof filterPhotos>[1]) => filterPhotos(photos, filter, 'lea').map(({ id }) => id).join('');

test('chaque filtre garde ses photos, dans le même ordre', () => {
  expect(ids('all')).toBe('abcd');
  expect(ids('mine')).toBe('b');
  expect(ids('commented')).toBe('c');
  expect(ids('uncertain')).toBe('d');
});

test('une photo préférée a plus de « j’aime » que de « je n’aime pas »', () => {
  expect(ids('liked')).toBe('a');
});
