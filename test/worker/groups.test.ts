import { env } from 'cloudflare:workers';
import { describe, expect, test } from 'vitest';
import { addPhoto, listPhotos, signUp, trip } from './helpers.ts';

const at = (day: number, hour: number) => Date.UTC(2026, 6, day, hour);

async function setup() {
  const group = await trip();
  const add = (hour: number, day = 15) => addPhoto(group.papa, group.album.id, { takenAt: at(day, hour) });
  const [a, b, c] = [await add(9), await add(10), await add(9, 18)];
  return { ...group, a, b, c, url: `/api/albums/${group.album.id}` };
}

describe('déplacer plusieurs photos', () => {
  test('elles arrivent ensemble, dans l’ordre donné, placées à la main', async () => {
    const { papa, lea, album, a, b, c, url } = await setup();
    const d = await addPhoto(papa, album.id, { takenAt: at(20, 9), takenAtSource: 'file' });
    const res = await lea.post(`${url}/photos/move`, { ids: [c, d], anchorId: a, side: 'after' });
    expect(res.status).toBe(200);
    const photos = await listPhotos(papa, album.id);
    expect(photos.map((photo) => photo.id)).toEqual([a, c, d, b]);
    expect(photos.map((photo) => photo.takenAtSource)).toEqual(['exif', 'manual', 'manual', 'exif']);
  });

  test('une photo supprimée entre-temps est ignorée, les autres bougent', async () => {
    const { papa, album, a, b, c, url } = await setup();
    await papa.del(`/api/photos/${b}`);
    await papa.post(`${url}/photos/move`, { ids: [b, c], anchorId: a, side: 'before' });
    expect((await listPhotos(papa, album.id)).map((photo) => photo.id)).toEqual([c, a]);
  });

  test("n'agit que sur les photos de l'album, pour ses membres", async () => {
    const { papa, a, c, url } = await setup();
    const voisin = await signUp('Voisin');
    const own = (await voisin.post('/api/albums', { title: 'A', theme: 'mer', password: 'marmotte' })).body.album.id;
    const mine = await addPhoto(voisin, own);
    const body = { ids: [c], anchorId: a, side: 'after' };
    expect((await voisin.post(`${url}/photos/move`, body)).status).toBe(404);
    expect((await voisin.post(`/api/albums/${own}/photos/move`, { ...body, anchorId: mine })).body.changed).toEqual([]);
    expect((await papa.post(`${url}/photos/move`, { ...body, anchorId: mine })).status).toBe(404);
  });
});

describe('ranger des photos dans une journée', () => {
  test('elles arrivent à la fin de la journée, dans l’ordre donné, placées à la main', async () => {
    const { papa, lea, album, a, b, c, url } = await setup();
    const d = await addPhoto(papa, album.id, { takenAt: at(20, 9), takenAtSource: 'file' });
    const res = await lea.post(`${url}/photos/move`, { ids: [d, c], day: '2026-07-15' });
    expect(res.status).toBe(200);
    const photos = await listPhotos(papa, album.id);
    expect(photos.map((photo) => photo.id)).toEqual([a, b, d, c]);
    expect(photos.map((photo) => photo.takenAtSource)).toEqual(['exif', 'exif', 'manual', 'manual']);
  });

  test('une journée encore vide convient aussi', async () => {
    const { papa, album, a, b, url } = await setup();
    await papa.post(`${url}/photos/move`, { ids: [a, b], day: '2026-07-17' });
    const moved = (await listPhotos(papa, album.id)).slice(0, 2);
    expect(moved.map((photo) => photo.id)).toEqual([a, b]);
    expect(moved.map((photo) => new Date(photo.sortAt).toISOString().slice(0, 10))).toEqual(['2026-07-17', '2026-07-17']);
  });

  test('une photo déjà dans la journée ne bouge pas ; une photo sans date y est vraiment rangée', async () => {
    const { papa, album, a, b, url } = await setup();
    const lost = await addPhoto(papa, album.id, { takenAt: at(15, 8), takenAtSource: 'file' });
    await papa.post(`${url}/photos/move`, { ids: [a, lost], day: '2026-07-15' });
    const photos = (await listPhotos(papa, album.id)).slice(0, 3);
    expect(photos.map((photo) => [photo.id, photo.takenAtSource])).toEqual([[a, 'exif'], [b, 'exif'], [lost, 'manual']]);
  });

  test('refuse une date impossible', async () => {
    const { papa, a, url } = await setup();
    for (const day of ['2026-02-30', 'hier', '0001-01-01']) {
      expect((await papa.post(`${url}/photos/move`, { ids: [a], day })).status).toBe(400);
    }
  });
});

describe('un souvenir sur plusieurs photos', () => {
  test('il apparaît sur chaque photo, avec le nombre de photos', async () => {
    const { papa, lea, album, a, b, c, url } = await setup();
    const res = await lea.post(`${url}/photo-comments`, { ids: [a, b], text: ' Le lion ! ' });
    expect(res.status).toBe(201);
    for (const id of [a, b]) {
      const { comments } = (await papa.get(`/api/photos/${id}/comments`)).body;
      expect(comments).toMatchObject([{ text: 'Le lion !', userName: 'Lea', photoCount: 2 }]);
    }
    expect((await papa.get(`/api/photos/${c}/comments`)).body.comments).toEqual([]);
    const counts = new Map((await listPhotos(papa, album.id)).map((photo) => [photo.id, photo.commentCount]));
    expect([a, b, c].map((id) => counts.get(id))).toEqual([1, 1, 0]);
  });

  test("le supprimer l'enlève de toutes les photos, et seulement pour son auteur", async () => {
    const { papa, lea, a, b, url } = await setup();
    await papa.post(`/api/photos/${b}/comments`, { text: 'Seul' });
    await lea.post(`${url}/photo-comments`, { ids: [a, b], text: 'Ensemble' });
    const { comments } = (await lea.get(`/api/photos/${a}/comments`)).body;
    const path = `/api/comments/${encodeURIComponent(comments[0].id)}`;
    expect((await papa.del(path)).status).toBe(403);
    expect((await lea.del(path)).status).toBe(200);
    expect((await lea.get(`/api/photos/${b}/comments`)).body.comments).toMatchObject([{ text: 'Seul', photoCount: 1 }]);
  });

  test("il n'apparaît qu'une fois quand deux de ses photos sont des doublons", async () => {
    const { papa, album, a, b, url } = await setup();
    await papa.post(`${url}/photo-comments`, { ids: [a, b], text: 'Ensemble' });
    await papa.post(`${url}/photos/duplicates`, { pairs: [{ keep: a, remove: b }] });
    expect((await papa.get(`/api/photos/${a}/comments`)).body.comments).toMatchObject([{ photoCount: 1 }]);
    expect((await listPhotos(papa, album.id)).find((photo) => photo.id === a)!.commentCount).toBe(1);
  });

  test("ignore les photos d'un autre album et refuse un texte vide ou un non-membre", async () => {
    const { papa, a, url } = await setup();
    const voisin = await signUp('Voisin');
    const own = (await voisin.post('/api/albums', { title: 'A', theme: 'mer', password: 'marmotte' })).body.album.id;
    expect((await voisin.post(`${url}/photo-comments`, { ids: [a], text: 'x' })).status).toBe(404);
    expect((await voisin.post(`/api/albums/${own}/photo-comments`, { ids: [a], text: 'x' })).status).toBe(404);
    expect((await papa.post(`${url}/photo-comments`, { ids: [a], text: ' ' })).status).toBe(400);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM comments').first<{ n: number }>())!.n).toBe(0);
  });
});
