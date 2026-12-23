import { expect, test } from 'vitest';
import { addPhoto, createAlbum, listPhotos, signUp, trip } from './helpers.ts';

const at = (day: number, hour: number) => Date.UTC(2026, 6, day, hour);

test('un membre déplace une photo WhatsApp dix jours plus tôt, tout le groupe le voit', async () => {
  const { papa, lea, album } = await trip();
  const first = await addPhoto(papa, album.id, { takenAt: at(12, 9) });
  const second = await addPhoto(papa, album.id, { takenAt: at(12, 11) });
  const stray = await addPhoto(papa, album.id, { takenAt: at(22, 12), takenAtSource: 'filename' });

  const res = await lea.post(`/api/photos/${stray}/move`, { anchorId: first, side: 'after' });
  expect(res).toMatchObject({ status: 200, body: { changed: [{ id: stray, sortAt: at(12, 10) }] } });

  const photos = await listPhotos(papa, album.id);
  expect(photos.map((photo) => photo.id)).toEqual([first, stray, second]);
  expect(photos[1]).toMatchObject({ takenAtSource: 'manual', takenAt: at(22, 12), sortAt: at(12, 10) });
});

test('déplacer dans une rafale décale aussi les suivantes', async () => {
  const { papa, album } = await trip();
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push(await addPhoto(papa, album.id, { takenAt: at(12, 9) }));
  const [a, b, c] = (await listPhotos(papa, album.id)).map((photo) => photo.id);
  await papa.post(`/api/photos/${a}/move`, { anchorId: b, side: 'after' });
  const photos = await listPhotos(papa, album.id);
  expect(photos.map((photo) => photo.id)).toEqual([b, a, c]);
  // Seule la photo déplacée à la main change de source.
  expect(photos.map((photo) => photo.takenAtSource)).toEqual(['exif', 'manual', 'exif']);
});

test('choisir une date à la main place la photo dans ce jour', async () => {
  const { papa, album } = await trip();
  await addPhoto(papa, album.id, { takenAt: at(12, 9) });
  const stray = await addPhoto(papa, album.id, { takenAt: at(22, 12), takenAtSource: 'file' });
  const res = await papa.post(`/api/photos/${stray}/move`, { at: at(11, 8) });
  expect(res.body.changed).toEqual([{ id: stray, sortAt: at(11, 8) }]);
  expect((await listPhotos(papa, album.id))[0]).toMatchObject({ id: stray, takenAtSource: 'manual' });
});

test('poser une photo sur elle-même ne la marque pas comme corrigée', async () => {
  const { papa, album } = await trip();
  const id = await addPhoto(papa, album.id, { takenAtSource: 'file' });
  const res = await papa.post(`/api/photos/${id}/move`, { anchorId: id, side: 'after' });
  expect(res).toMatchObject({ status: 200, body: { changed: [] } });
  expect((await listPhotos(papa, album.id))[0]!.takenAtSource).toBe('file');
});

test("refuse un repère d'un autre album, une photo supprimée, un non-membre et un corps vide", async () => {
  const { papa, album } = await trip();
  const voisin = await signUp('Voisin');
  const id = await addPhoto(papa, album.id);
  const gone = await addPhoto(papa, album.id);
  await papa.del(`/api/photos/${gone}`);
  const other = await createAlbum(papa);
  const elsewhere = await addPhoto(papa, other.id);
  const move = (client: typeof papa, body: unknown) => client.post(`/api/photos/${id}/move`, body);
  expect((await move(papa, { anchorId: elsewhere, side: 'after' })).status).toBe(404);
  expect((await move(papa, { anchorId: gone, side: 'after' })).status).toBe(404);
  expect((await move(voisin, { at: 0 })).status).toBe(404);
  expect((await move(papa, {})).status).toBe(400);
});
