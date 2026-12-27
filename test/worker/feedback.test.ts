import { describe, expect, test } from 'vitest';
import { addPhoto, listPhotos, signUp, trip } from './helpers.ts';

describe('voter', () => {
  test('le dernier choix gagne et les compteurs suivent', async () => {
    const { papa, lea, album } = await trip();
    const id = await addPhoto(papa, album.id);
    expect((await papa.put(`/api/photos/${id}/vote`, { value: 1 })).status).toBe(200);
    await lea.put(`/api/photos/${id}/vote`, { value: 1 });
    expect(await listPhotos(papa, album.id)).toMatchObject([{ likes: 2, dislikes: 0, myVote: 1 }]);
    await papa.put(`/api/photos/${id}/vote`, { value: -1 });
    expect(await listPhotos(papa, album.id)).toMatchObject([{ likes: 1, dislikes: 1, myVote: -1 }]);
    expect(await listPhotos(lea, album.id)).toMatchObject([{ myVote: 1 }]);
  });

  test('neutre veut dire vue sans avis, et null la rend de nouveau « pas vue »', async () => {
    const { papa, album } = await trip();
    const id = await addPhoto(papa, album.id);
    const seen = async () => (await papa.get(`/api/albums/${album.id}`)).body.album.seenCount;
    await papa.put(`/api/photos/${id}/vote`, { value: 0 });
    expect(await listPhotos(papa, album.id)).toMatchObject([{ likes: 0, dislikes: 0, myVote: 0 }]);
    expect(await seen()).toBe(1);
    await papa.put(`/api/photos/${id}/vote`, { value: null });
    expect(await listPhotos(papa, album.id)).toMatchObject([{ myVote: null }]);
    expect(await seen()).toBe(0);
  });

  test('refuse toute autre valeur', async () => {
    const { papa, album } = await trip();
    const id = await addPhoto(papa, album.id);
    for (const value of [2, 0.5, '1', undefined]) {
      expect((await papa.put(`/api/photos/${id}/vote`, { value })).status).toBe(400);
    }
  });

  test("la photo la plus aimée devient la couverture de l'album", async () => {
    const { papa, album } = await trip();
    await addPhoto(papa, album.id, { takenAt: 1000 });
    const loved = await addPhoto(papa, album.id, { takenAt: 2000 });
    await papa.put(`/api/photos/${loved}/vote`, { value: 1 });
    const photo = (await listPhotos(papa, album.id)).find((item) => item.id === loved)!;
    expect((await papa.get('/api/albums')).body.albums[0].coverKey).toBe(photo.thumbKey);
  });
});

describe('commenter', () => {
  test('un souvenir sur une photo se lit, se compte et porte le prénom', async () => {
    const { papa, lea, album } = await trip();
    const id = await addPhoto(papa, album.id);
    const res = await lea.post(`/api/photos/${id}/comments`, { text: '  On avait si froid !  ' });
    expect(res).toMatchObject({ status: 201, body: { comment: { text: 'On avait si froid !', userName: 'Lea' } } });
    const { comments } = (await papa.get(`/api/photos/${id}/comments`)).body;
    expect(comments).toEqual([
      { id: expect.any(String), userId: lea.id, userName: 'Lea', text: 'On avait si froid !', day: null,
        photoCount: 1, createdAt: expect.any(Number) },
    ]);
    expect(await listPhotos(papa, album.id)).toMatchObject([{ commentCount: 1 }]);
  });

  test("un souvenir de journée reste attaché à son jour et ne compte pas pour les photos", async () => {
    const { papa, album } = await trip();
    await addPhoto(papa, album.id);
    const url = `/api/albums/${album.id}/day-comments`;
    expect((await papa.post(url, { day: '2026-07-15', text: 'La montée' })).status).toBe(201);
    expect((await papa.get(url)).body.comments).toMatchObject([{ day: '2026-07-15', text: 'La montée' }]);
    expect(await listPhotos(papa, album.id)).toMatchObject([{ commentCount: 0 }]);
  });

  test('refuse un texte vide ou trop long et un jour impossible', async () => {
    const { papa, album } = await trip();
    const id = await addPhoto(papa, album.id);
    expect((await papa.post(`/api/photos/${id}/comments`, { text: '   ' })).status).toBe(400);
    expect((await papa.post(`/api/photos/${id}/comments`, { text: 'a'.repeat(2001) })).status).toBe(400);
    const day = await papa.post(`/api/albums/${album.id}/day-comments`, { day: '2026-02-30', text: 'x' });
    expect(day.status).toBe(400);
  });

  test('chacun supprime seulement ses propres commentaires', async () => {
    const { papa, lea, album } = await trip();
    const id = await addPhoto(papa, album.id);
    const { comment } = (await lea.post(`/api/photos/${id}/comments`, { text: 'Souvenir' })).body;
    expect((await papa.del(`/api/comments/${comment.id}`)).status).toBe(403);
    expect((await lea.del(`/api/comments/${comment.id}`)).status).toBe(200);
    expect((await papa.get(`/api/photos/${id}/comments`)).body.comments).toEqual([]);
  });
});

test("un non-membre ne vote pas, ne lit pas et n'écrit pas", async () => {
  const { papa, album } = await trip();
  const voisin = await signUp('Voisin');
  const id = await addPhoto(papa, album.id);
  const { comment } = (await papa.post(`/api/photos/${id}/comments`, { text: 'Privé' })).body;
  const day = `/api/albums/${album.id}/day-comments`;
  const replies = await Promise.all([
    voisin.put(`/api/photos/${id}/vote`, { value: 1 }),
    voisin.get(`/api/photos/${id}/comments`),
    voisin.post(`/api/photos/${id}/comments`, { text: 'x' }),
    voisin.get(day),
    voisin.post(day, { day: '2026-07-15', text: 'x' }),
    voisin.del(`/api/comments/${comment.id}`),
  ]);
  expect(replies.map((reply) => reply.status)).toEqual([404, 404, 404, 404, 404, 404]);
});
