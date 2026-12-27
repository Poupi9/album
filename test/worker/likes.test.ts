import { expect, test } from 'vitest';
import { addPhoto, signUp, trip } from './helpers.ts';

test('dit qui aime la photo, mais pas qui ne l’aime pas', async () => {
  const { papa, lea, album } = await trip();
  const [a, b] = [await addPhoto(papa, album.id), await addPhoto(papa, album.id)];
  await papa.put(`/api/photos/${a}/vote`, { value: 1 });
  await lea.put(`/api/photos/${a}/vote`, { value: -1 });
  await lea.put(`/api/photos/${b}/vote`, { value: 1 });
  expect((await lea.get(`/api/photos/${a}/likes`)).body).toEqual({ userIds: [papa.id] });
  expect((await (await signUp('Voisin')).get(`/api/photos/${a}/likes`)).status).toBe(404);
});
