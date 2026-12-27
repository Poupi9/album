import { describe, expect, test } from 'vitest';
import { ALBUM_PASSWORD, Client, createAlbum, joinAlbum, signUp } from './helpers.ts';

describe('créer un album', () => {
  test('le créateur le voit avec son code, un autre compte ne le voit pas', async () => {
    const [papa, voisin] = [await signUp('Papa'), await signUp('Voisin')];
    const res = await papa.post('/api/albums', {
      title: 'Dolomites',
      startDate: '2026-07-12',
      endDate: '2026-07-20',
      theme: 'montagne',
      password: ALBUM_PASSWORD,
    });
    expect(res.status).toBe(201);
    expect(res.body.album).toMatchObject({
      title: 'Dolomites',
      startDate: '2026-07-12',
      endDate: '2026-07-20',
      theme: 'montagne',
      role: 'creator',
      memberCount: 1,
      photoCount: 0,
      seenCount: 0,
      inviteCode: expect.stringMatching(/^[A-HJKMNP-Z2-9]{8}$/),
      inviteToken: expect.stringMatching(/^[0-9a-f]{32}$/),
      members: [{ id: papa.id, name: 'Papa', role: 'creator', photoCount: 0, seenCount: 0 }],
    });
    expect(JSON.stringify(res.body)).not.toContain('pbkdf2');
    expect((await papa.get('/api/albums')).body.albums).toHaveLength(1);
    expect((await voisin.get('/api/albums')).body.albums).toEqual([]);
  });

  test('refuse une fin avant le début, une date impossible et un thème inconnu', async () => {
    const papa = await signUp('Papa');
    const base = { title: 'Test', theme: 'mer', password: ALBUM_PASSWORD };
    const bad = [
      { ...base, startDate: '2026-07-20', endDate: '2026-07-12' },
      { ...base, startDate: '2026-02-30' },
      { ...base, theme: 'espace' },
      { ...base, title: '   ' },
    ];
    for (const body of bad) expect((await papa.post('/api/albums', body)).status).toBe(400);
  });

  test('exige une connexion', async () => {
    expect((await new Client().get('/api/albums')).status).toBe(401);
  });
});

describe('rejoindre un album', () => {
  test('accepte le code en minuscules, avec espaces et tirets', async () => {
    const [papa, lea] = [await signUp('Papa'), await signUp('Lea')];
    const album = await createAlbum(papa);
    const code = `${album.inviteCode.slice(0, 4)} - ${album.inviteCode.slice(4)}`.toLowerCase();
    const res = await lea.post('/api/albums/join', { code, password: ALBUM_PASSWORD });
    expect(res).toMatchObject({ status: 200, body: { albumId: album.id } });
    const detail = (await lea.get(`/api/albums/${album.id}`)).body.album;
    expect(detail).toMatchObject({ role: 'member', memberCount: 2 });
    expect(detail.members.map((member: any) => member.name)).toEqual(['Papa', 'Lea']);
  });

  test('rejoindre deux fois ne crée pas de doublon et garde le rôle', async () => {
    const papa = await signUp('Papa');
    const album = await createAlbum(papa);
    expect((await joinAlbum(papa, album)).status).toBe(200);
    const detail = (await papa.get(`/api/albums/${album.id}`)).body.album;
    expect(detail).toMatchObject({ role: 'creator', memberCount: 1 });
  });

  test('répond la même chose pour un mauvais mot de passe et un code inconnu', async () => {
    const [papa, lea] = [await signUp('Papa'), await signUp('Lea')];
    const album = await createAlbum(papa);
    const wrong = await lea.post('/api/albums/join', { code: album.inviteCode, password: 'faux' });
    const unknown = await lea.post('/api/albums/join', { code: 'ZZZZZZZZ', password: ALBUM_PASSWORD });
    expect(wrong).toMatchObject({ status: 401, body: { error: { code: 'bad_invite' } } });
    expect(unknown).toMatchObject({ status: 401, body: wrong.body });
  });

  test('bloque après 10 échecs', async () => {
    const [papa, lea] = [await signUp('Papa'), await signUp('Lea')];
    const album = await createAlbum(papa);
    for (let i = 0; i < 10; i++) {
      await lea.post('/api/albums/join', { code: album.inviteCode, password: 'faux' });
    }
    expect((await joinAlbum(lea, album)).status).toBe(429);
  });
});

describe("lien d'invitation", () => {
  test("montre qui invite et dans quel album, avant même d'avoir un compte", async () => {
    const album = await createAlbum(await signUp('Papa'));
    const res = await new Client().get(`/api/invitations/${album.inviteToken}`);
    expect(res).toMatchObject({ status: 200 });
    expect(res.body).toEqual({ invitation: { title: 'Dolomites', theme: 'montagne', from: 'Papa' } });
  });

  test('fait entrer sans mot de passe, une seule fois, et garde le rôle', async () => {
    const [papa, lea] = [await signUp('Papa'), await signUp('Lea')];
    const album = await createAlbum(papa);
    const path = `/api/invitations/${album.inviteToken}/join`;
    for (const client of [lea, lea, papa]) {
      expect(await client.post(path)).toMatchObject({ status: 200, body: { albumId: album.id } });
    }
    const detail = (await papa.get(`/api/albums/${album.id}`)).body.album;
    expect(detail).toMatchObject({ role: 'creator', memberCount: 2 });
  });

  test('entrer exige un compte', async () => {
    const album = await createAlbum(await signUp('Papa'));
    expect((await new Client().post(`/api/invitations/${album.inviteToken}/join`)).status).toBe(401);
  });

  test('un lien inconnu ou un album supprimé ne disent rien', async () => {
    const [papa, lea] = [await signUp('Papa'), await signUp('Lea')];
    const album = await createAlbum(papa);
    await papa.del(`/api/albums/${album.id}`);
    for (const token of [album.inviteToken, '0'.repeat(32), album.inviteCode]) {
      expect((await lea.get(`/api/invitations/${token}`)).status).toBe(404);
      expect((await lea.post(`/api/invitations/${token}/join`)).status).toBe(404);
    }
  });

  test("changer le mot de passe crée un nouveau lien et coupe l'ancien ; changer le titre le garde", async () => {
    const [papa, lea] = [await signUp('Papa'), await signUp('Lea')];
    const album = await createAlbum(papa);
    const renamed = (await papa.patch(`/api/albums/${album.id}`, { title: 'Été' })).body.album;
    expect(renamed.inviteToken).toBe(album.inviteToken);
    const changed = (await papa.patch(`/api/albums/${album.id}`, { password: 'nouveau-mot' })).body.album;
    expect((await lea.post(`/api/invitations/${album.inviteToken}/join`)).status).toBe(404);
    expect((await lea.post(`/api/invitations/${changed.inviteToken}/join`)).status).toBe(200);
  });
});

describe('droits', () => {
  test('un non-membre ne voit rien, pas même que l’album existe', async () => {
    const [papa, voisin] = [await signUp('Papa'), await signUp('Voisin')];
    const { id } = await createAlbum(papa);
    expect((await voisin.get(`/api/albums/${id}`)).status).toBe(404);
    expect((await voisin.patch(`/api/albums/${id}`, { title: 'Pris' })).status).toBe(404);
    expect((await voisin.del(`/api/albums/${id}`)).status).toBe(404);
  });

  test('un simple membre ne peut ni modifier ni supprimer', async () => {
    const [papa, lea] = [await signUp('Papa'), await signUp('Lea')];
    const album = await createAlbum(papa);
    await joinAlbum(lea, album);
    const res = await lea.patch(`/api/albums/${album.id}`, { title: 'Autre' });
    expect(res).toMatchObject({ status: 403, body: { error: { code: 'creator_only' } } });
    expect((await lea.del(`/api/albums/${album.id}`)).status).toBe(403);
  });

  test("le créateur change le titre et le mot de passe ; l'ancien ne marche plus", async () => {
    const [papa, lea] = [await signUp('Papa'), await signUp('Lea')];
    const album = await createAlbum(papa);
    const res = await papa.patch(`/api/albums/${album.id}`, { title: 'Été 2026', password: 'nouveau-mot' });
    expect(res.body.album).toMatchObject({ title: 'Été 2026', theme: 'montagne', startDate: '2026-07-12' });
    expect((await joinAlbum(lea, album)).status).toBe(401);
    const join = await lea.post('/api/albums/join', { code: album.inviteCode, password: 'nouveau-mot' });
    expect(join.status).toBe(200);
  });

  test('modifier une seule date ne peut pas inverser le voyage', async () => {
    const papa = await signUp('Papa');
    const album = await createAlbum(papa);
    expect((await papa.patch(`/api/albums/${album.id}`, { endDate: '2026-07-01' })).status).toBe(400);
  });

  test('un album supprimé disparaît pour tout le monde', async () => {
    const [papa, lea] = [await signUp('Papa'), await signUp('Lea')];
    const album = await createAlbum(papa);
    await joinAlbum(lea, album);
    expect((await papa.del(`/api/albums/${album.id}`)).status).toBe(200);
    for (const client of [papa, lea]) {
      expect((await client.get('/api/albums')).body.albums).toEqual([]);
      expect((await client.get(`/api/albums/${album.id}`)).status).toBe(404);
    }
    expect((await joinAlbum(lea, album)).status).toBe(401);
  });
});
