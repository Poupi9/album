import { expect, test } from 'vitest';
import { addPhoto, type Client, listPhotos, signUp, trip } from './helpers.ts';

const at = (hour: number) => Date.UTC(2026, 6, 15, hour);

async function setup() {
  const group = await trip();
  const [a, b, c] = [
    await addPhoto(group.papa, group.album.id, { takenAt: at(9) }),
    await addPhoto(group.papa, group.album.id, { takenAt: at(10) }),
    await addPhoto(group.papa, group.album.id, { takenAt: at(11) }),
  ];
  const keys = new Map((await listPhotos(group.papa, group.album.id)).map((p) => [p.thumbKey, p.id]));
  const cover = async (client: Client) =>
    keys.get((await client.get('/api/albums')).body.albums[0].coverKey);
  return { ...group, a, b, c, cover, url: `/api/albums/${group.album.id}` };
}

test('tout le groupe peut choisir la couverture, qui passe avant la photo la plus aimée', async () => {
  const { papa, lea, a, b, c, cover, url } = await setup();
  await papa.put(`/api/photos/${b}/vote`, { value: 1 });
  expect(await cover(papa)).toBe(b);
  expect((await lea.put(`${url}/cover`, { photoId: c })).status).toBe(200);
  expect(await cover(papa)).toBe(c);
  expect((await papa.get(url)).body.album.coverPhotoId).toBe(c);
  await papa.put(`${url}/cover`, { photoId: null });
  expect(await cover(lea)).toBe(b);
  expect(a).toBeTruthy();
});

test('une couverture supprimée laisse la place au choix automatique', async () => {
  const { papa, a, c, cover, url } = await setup();
  await papa.put(`${url}/cover`, { photoId: c });
  await papa.del(`/api/photos/${c}`);
  expect(await cover(papa)).toBe(a);
});

test("une couverture retirée comme doublon est remplacée par la photo gardée", async () => {
  const { papa, b, c, cover, url } = await setup();
  await papa.put(`${url}/cover`, { photoId: c });
  await papa.post(`${url}/photos/duplicates`, { pairs: [{ keep: b, remove: c }] });
  expect(await cover(papa)).toBe(b);
});

test("refuse la photo d'un autre album, et une personne hors du groupe", async () => {
  const { papa, a, url } = await setup();
  const voisin = await signUp('Voisin');
  const own = (await voisin.post('/api/albums', { title: 'A', theme: 'mer', password: 'marmotte' })).body.album.id;
  const mine = await addPhoto(voisin, own);
  expect((await papa.put(`${url}/cover`, { photoId: mine })).status).toBe(404);
  expect((await voisin.put(`${url}/cover`, { photoId: a })).status).toBe(404);
});
