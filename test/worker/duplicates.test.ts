import { env } from 'cloudflare:workers';
import { expect, test } from 'vitest';
import { addPhoto, listPhotos, photoForm, signUp, trip } from './helpers.ts';

async function setup() {
  const group = await trip();
  const url = `/api/albums/${group.album.id}/photos`;
  const keep = await addPhoto(group.papa, group.album.id);
  const contentHash = 'd'.repeat(64);
  const remove = await addPhoto(group.lea, group.album.id, { contentHash });
  return { ...group, url, keep, remove, contentHash };
}

test('la copie part, ses votes et ses souvenirs passent sur la photo gardée', async () => {
  const { papa, lea, album, url, keep, remove } = await setup();
  await papa.put(`/api/photos/${keep}/vote`, { value: -1 });
  await papa.put(`/api/photos/${remove}/vote`, { value: 1 });
  await lea.put(`/api/photos/${remove}/vote`, { value: 1 });
  await lea.post(`/api/photos/${remove}/comments`, { text: 'Quel lion !' });
  const res = await papa.post(`${url}/duplicates`, { pairs: [{ keep, remove }] });
  expect(res.body).toEqual({ removed: [remove] });
  expect(await listPhotos(papa, album.id)).toMatchObject([
    { id: keep, likes: 1, dislikes: 1, myVote: -1, commentCount: 1 },
  ]);
});

test("la copie est dans la corbeille de son auteur, marquée comme doublon", async () => {
  const { papa, lea, url, keep, remove } = await setup();
  await papa.post(`${url}/duplicates`, { pairs: [{ keep, remove }] });
  expect((await lea.get(`${url}/trash`)).body.photos).toMatchObject([
    { id: remove, duplicate: 1, deletedByName: 'Papa' },
  ]);
});

test("ne supprime jamais les deux copies, ni une photo d'un autre album", async () => {
  const { papa, album, url, keep, remove } = await setup();
  const crossed = [{ keep, remove }, { keep: remove, remove: keep }, { keep, remove: keep }];
  await papa.post(`${url}/duplicates`, { pairs: crossed });
  expect(await listPhotos(papa, album.id)).toHaveLength(1);

  const voisin = await signUp('Voisin');
  const own = (await voisin.post('/api/albums', { title: 'A', theme: 'mer', password: 'marmotte' })).body.album.id;
  const mine = await addPhoto(voisin, own);
  const left = (await listPhotos(papa, album.id))[0]!.id;
  const res = await voisin.post(`/api/albums/${own}/photos/duplicates`, { pairs: [{ keep: mine, remove: left }] });
  expect(res.body.removed).toEqual([]);
  expect((await voisin.post(`${url}/duplicates`, { pairs: [] })).status).toBe(404);
});

test('annuler remet les photos et empêche de les reprendre pour des doublons', async () => {
  const { papa, album, url, keep, remove } = await setup();
  await papa.post(`${url}/duplicates`, { pairs: [{ keep, remove }] });
  await papa.post(`${url}/duplicates/restore`, { ids: [remove] });
  const back = (await listPhotos(papa, album.id)).find((photo) => photo.id === remove);
  expect(back).toMatchObject({ keptApart: 1 });
  expect((await papa.post(`${url}/duplicates`, { pairs: [{ keep, remove }] })).body.removed).toEqual([]);
});

test('annuler ne ressort pas une photo supprimée à la main', async () => {
  const { papa, lea, album, url, keep, remove } = await setup();
  await lea.del(`/api/photos/${remove}`);
  await papa.post(`${url}/duplicates/restore`, { ids: [remove] });
  expect((await listPhotos(papa, album.id)).map((photo) => photo.id)).toEqual([keep]);
});

test('renvoyer un doublon supprimé ne le fait pas revenir', async () => {
  const { papa, lea, album, url, keep, remove, contentHash } = await setup();
  await lea.post(`${url}/duplicates`, { pairs: [{ keep, remove }] });
  expect((await lea.get(`${url}/hashes`)).body.hashes).toEqual([contentHash]);
  expect((await lea.post(url, photoForm({ contentHash }))).body.status).toBe('duplicate');
  expect(await listPhotos(papa, album.id)).toHaveLength(1);
  expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM photos').first<{ n: number }>())!.n).toBe(2);
});
