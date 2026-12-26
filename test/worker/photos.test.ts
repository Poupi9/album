import { env } from 'cloudflare:workers';
import { describe, expect, test } from 'vitest';
import type { PhotoMeta } from '../../shared/types.ts';
import {
  addPhoto,
  type Client,
  createAlbum,
  joinAlbum,
  listPhotos,
  photoForm,
  signUp,
  trip,
} from './helpers.ts';

describe('envoyer une photo', () => {
  test('la photo est listée et ses deux images se lisent', async () => {
    const { papa, album } = await trip();
    const res = await papa.post(
      `/api/albums/${album.id}/photos`,
      photoForm({ fileName: 'lac.jpg', takenAt: 1000, lat: 46.4, lng: 11.8, width: 2500, height: 1875 }),
    );
    expect(res).toMatchObject({ status: 201, body: { status: 'created' } });
    const { photos, nextCursor } = (await papa.get(`/api/albums/${album.id}/photos`)).body;
    expect(nextCursor).toBeNull();
    expect(photos).toEqual([
      {
        id: res.body.id,
        uploaderId: papa.id,
        fileName: 'lac.jpg',
        takenAt: 1000,
        takenAtSource: 'exif',
        sortAt: 1000,
        aiPlaced: 0,
        keptApart: 0,
        lat: 46.4,
        lng: 11.8,
        width: 2500,
        height: 1875,
        albumKey: expect.stringMatching(/^[0-9a-f]{32,}$/),
        thumbKey: expect.stringMatching(/^[0-9a-f]{32,}$/),
        phash: expect.any(String),
        likes: 0,
        dislikes: 0,
        commentCount: 0,
        myVote: null,
      },
    ]);
    const image = await papa.get(`/img/${photos[0].albumKey}`);
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/jpeg');
    expect(image.headers.get('cache-control')).toContain('immutable');
    expect(new Uint8Array(image.body as any).slice(0, 3)).toEqual(new Uint8Array([0xff, 0xd8, 0xff]));
    expect((await papa.get(`/img/${photos[0].thumbKey}`)).status).toBe(200);
    expect((await papa.get(`/img/${'0'.repeat(32)}`)).status).toBe(404);
  });

  test('les images gardent leur mise en cache quand R2 les sert sans passer par le Worker', async () => {
    const { papa, album } = await trip();
    await addPhoto(papa, album.id);
    const { objects } = await env.PHOTOS.list();
    for (const { key } of objects) {
      expect((await env.PHOTOS.head(key))!.httpMetadata).toMatchObject({
        contentType: 'image/jpeg',
        cacheControl: expect.stringContaining('immutable'),
      });
    }
  });

  test('la même photo renvoyée par la même personne ne crée pas de doublon', async () => {
    const { papa, lea, album } = await trip();
    const first = await addPhoto(papa, album.id, { contentHash: 'a'.repeat(64) });
    const again = await papa.post(`/api/albums/${album.id}/photos`, photoForm({ contentHash: 'a'.repeat(64) }));
    expect(again).toMatchObject({ status: 200, body: { id: first, status: 'duplicate' } });
    const other = await lea.post(`/api/albums/${album.id}/photos`, photoForm({ contentHash: 'a'.repeat(64) }));
    expect(other).toMatchObject({ status: 201, body: { status: 'created' } });
    expect(await listPhotos(papa, album.id)).toHaveLength(2);
    expect((await env.PHOTOS.list()).objects.length).toBeGreaterThan(0);
  });

  test('renvoyer une photo supprimée remet aussi sa date et sa position à jour', async () => {
    const { papa, album } = await trip();
    const send = (meta: Partial<PhotoMeta>) =>
      papa.post(`/api/albums/${album.id}/photos`, photoForm({ contentHash: 'f'.repeat(64), ...meta }));
    const { id } = (await send({ takenAt: 9000, takenAtSource: 'file' })).body;
    await papa.del(`/api/photos/${id}`);
    const again = await send({ takenAt: 5000, takenAtSource: 'exif', lat: 46.4, lng: 11.8 });
    expect(again.body).toEqual({ id, status: 'restored' });
    expect((await listPhotos(papa, album.id))[0]).toMatchObject({
      takenAt: 5000,
      takenAtSource: 'exif',
      sortAt: 5000,
      lat: 46.4,
      lng: 11.8,
    });
  });

  test('renvoyer une photo supprimée garde la date corrigée à la main', async () => {
    const { papa, album } = await trip();
    const form = () => photoForm({ contentHash: 'e'.repeat(64), takenAt: 9000, takenAtSource: 'file' });
    const { id } = (await papa.post(`/api/albums/${album.id}/photos`, form())).body;
    const at = Date.UTC(2026, 6, 15, 12);
    expect((await papa.post(`/api/photos/${id}/move`, { at })).status).toBe(200);
    await papa.del(`/api/photos/${id}`);
    await papa.post(`/api/albums/${album.id}/photos`, form());
    expect((await listPhotos(papa, album.id))[0]).toMatchObject({ sortAt: at, takenAtSource: 'manual' });
  });

  test('une réponse perdue après enregistrement ne détruit pas les images', async () => {
    const { papa, album } = await trip();
    const statement = Object.getPrototypeOf(env.DB.prepare('SELECT 1'));
    const run = statement.run;
    let cut = false;
    statement.run = async function (this: D1PreparedStatement, ...args: []) {
      const result = await run.apply(this, args);
      if (!cut && result.meta.changes === 1) {
        cut = true;
        throw new Error('réponse perdue');
      }
      return result;
    };
    const form = () => photoForm({ contentHash: 'd'.repeat(64) });
    try {
      await papa.post(`/api/albums/${album.id}/photos`, form());
    } finally {
      statement.run = run;
    }
    expect(cut).toBe(true);
    await papa.post(`/api/albums/${album.id}/photos`, form());
    const [photo] = await listPhotos(papa, album.id);
    expect((await papa.get(`/img/${photo!.albumKey}`)).status).toBe(200);
    expect((await papa.get(`/img/${photo!.thumbKey}`)).status).toBe(200);
  });

  test('un doublon ne laisse aucune image orpheline', async () => {
    const { papa, album } = await trip();
    await addPhoto(papa, album.id, { contentHash: 'a'.repeat(64) });
    const before = (await env.PHOTOS.list()).objects.length;
    await papa.post(`/api/albums/${album.id}/photos`, photoForm({ contentHash: 'a'.repeat(64) }));
    expect((await env.PHOTOS.list()).objects.length).toBe(before);
  });

  test("refuse un fichier qui n'est pas un JPEG et des informations impossibles", async () => {
    const { papa, album } = await trip();
    const send = (form: FormData) => papa.post(`/api/albums/${album.id}/photos`, form);
    expect((await send(photoForm({}, new Blob(['<svg/>'], { type: 'image/jpeg' })))).status).toBe(400);
    expect((await send(photoForm({ lat: 91, lng: 0 }))).status).toBe(400);
    expect((await send(photoForm({ contentHash: 'court' }))).status).toBe(400);
    expect((await send(photoForm({ takenAt: Number.NaN }))).status).toBe(400);
    expect((await send(new FormData())).status).toBe(400);
    expect(await listPhotos(papa, album.id)).toEqual([]);
  });

  test('donne la liste de mes empreintes pour reprendre un envoi interrompu', async () => {
    const { papa, lea, album } = await trip();
    await addPhoto(papa, album.id, { contentHash: 'a'.repeat(64) });
    await addPhoto(lea, album.id, { contentHash: 'b'.repeat(64) });
    const res = await papa.get(`/api/albums/${album.id}/photos/hashes`);
    expect(res.body).toEqual({ hashes: ['a'.repeat(64)] });
  });
});

describe('lister', () => {
  test('501 photos à la même seconde arrivent en deux pages, sans trou ni doublon', async () => {
    const { papa, album } = await trip();
    const insert = env.DB.prepare(
      `INSERT INTO photos (id, album_id, uploader_id, file_name, content_hash, phash, taken_at,
         taken_at_source, sort_at, width, height, album_key, thumb_key, created_at)
       VALUES (?, ?, ?, 'x.jpg', ?, '0', 5000, 'exif', 5000, 10, 10, ?, ?, 0)`,
    );
    const ids = Array.from({ length: 501 }, (_, i) => `p${String(i).padStart(4, '0')}`);
    await env.DB.batch(ids.map((id) => insert.bind(id, album.id, papa.id, id, `a${id}`, `t${id}`)));
    const first = (await papa.get(`/api/albums/${album.id}/photos`)).body;
    expect(first.photos).toHaveLength(500);
    const second = (await papa.get(`/api/albums/${album.id}/photos?cursor=${first.nextCursor}`)).body;
    expect(second.nextCursor).toBeNull();
    expect([...first.photos, ...second.photos].map((photo: any) => photo.id)).toEqual(ids);
  });

  test('un curseur abîmé est refusé', async () => {
    const { papa, album } = await trip();
    expect((await papa.get(`/api/albums/${album.id}/photos?cursor=nimporte`)).status).toBe(400);
  });

  test('range les photos par date', async () => {
    const { papa, lea, album } = await trip();
    const late = await addPhoto(papa, album.id, { takenAt: 9000 });
    const early = await addPhoto(lea, album.id, { takenAt: 1000 });
    expect((await listPhotos(papa, album.id)).map((photo) => photo.id)).toEqual([early, late]);
  });
});

describe('supprimer et restaurer', () => {
  test("la photo part dans la corbeille de son auteur, puis revient", async () => {
    const { papa, lea, album } = await trip();
    const id = await addPhoto(papa, album.id, { fileName: 'flou.jpg' });
    expect((await papa.del(`/api/photos/${id}`)).status).toBe(200);
    expect(await listPhotos(papa, album.id)).toEqual([]);
    const trash = (await papa.get(`/api/albums/${album.id}/photos/trash`)).body.photos;
    expect(trash).toEqual([
      {
        id,
        fileName: 'flou.jpg',
        thumbKey: expect.any(String),
        deletedAt: expect.any(Number),
        deletedByName: 'Papa',
        duplicate: 0,
      },
    ]);
    expect((await lea.get(`/api/albums/${album.id}/photos/trash`)).body.photos).toEqual([]);
    expect((await papa.post(`/api/photos/${id}/restore`)).status).toBe(200);
    expect(await listPhotos(papa, album.id)).toHaveLength(1);
  });

  test("tout le groupe peut supprimer ; l'auteur et la personne qui a supprimé peuvent restaurer", async () => {
    const { papa, lea, album } = await trip();
    const max = await signUp('Max');
    await joinAlbum(max, album);
    const id = await addPhoto(papa, album.id);
    const trashOf = async (client: Client) =>
      (await client.get(`/api/albums/${album.id}/photos/trash`)).body.photos;
    expect((await lea.del(`/api/photos/${id}`)).status).toBe(200);
    expect(await listPhotos(papa, album.id)).toEqual([]);
    expect(await trashOf(papa)).toMatchObject([{ id, deletedByName: 'Lea', duplicate: 0 }]);
    expect(await trashOf(lea)).toHaveLength(1);
    expect(await trashOf(max)).toEqual([]);
    expect((await max.post(`/api/photos/${id}/restore`)).status).toBe(403);
    expect((await lea.post(`/api/photos/${id}/restore`)).status).toBe(200);
    await lea.del(`/api/photos/${id}`);
    expect((await papa.post(`/api/photos/${id}/restore`)).status).toBe(200);
  });

  test("une photo supprimée par quelqu'un d'autre ne revient pas quand son auteur la renvoie", async () => {
    const { papa, lea, album } = await trip();
    const contentHash = 'b'.repeat(64);
    const id = await addPhoto(papa, album.id, { contentHash });
    await lea.del(`/api/photos/${id}`);
    expect((await papa.get(`/api/albums/${album.id}/photos/hashes`)).body.hashes).toEqual([contentHash]);
    const again = await papa.post(`/api/albums/${album.id}/photos`, photoForm({ contentHash }));
    expect(again.body).toEqual({ id, status: 'duplicate' });
    expect(await listPhotos(papa, album.id)).toEqual([]);
  });

  test('une photo supprimée puis renvoyée revient avec ses votes', async () => {
    const { papa, lea, album } = await trip();
    const contentHash = 'c'.repeat(64);
    const id = await addPhoto(papa, album.id, { contentHash });
    await env.DB.prepare('INSERT INTO votes VALUES (?, ?, 1, 0)').bind(id, lea.id).run();
    await papa.del(`/api/photos/${id}`);
    expect((await papa.get(`/api/albums/${album.id}/photos/hashes`)).body.hashes).toEqual([]);
    const again = await papa.post(`/api/albums/${album.id}/photos`, photoForm({ contentHash }));
    expect(again).toMatchObject({ status: 200, body: { id, status: 'restored' } });
    expect(await listPhotos(papa, album.id)).toMatchObject([{ id, likes: 1 }]);
  });
});

test("un non-membre n'obtient rien, même avec les bons identifiants", async () => {
  const papa = await signUp('Papa');
  const voisin = await signUp('Voisin');
  const album = await createAlbum(papa);
  const id = await addPhoto(papa, album.id);
  const base = `/api/albums/${album.id}/photos`;
  expect((await voisin.get(base)).status).toBe(404);
  expect((await voisin.get(`${base}/hashes`)).status).toBe(404);
  expect((await voisin.get(`${base}/trash`)).status).toBe(404);
  expect((await voisin.post(base, photoForm())).status).toBe(404);
  expect((await voisin.del(`/api/photos/${id}`)).status).toBe(404);
  await papa.del(`/api/photos/${id}`);
  expect((await voisin.post(`/api/photos/${id}/restore`)).status).toBe(404);
  await joinAlbum(voisin, album);
  expect((await voisin.get(base)).status).toBe(200);
});
