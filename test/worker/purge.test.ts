import { env } from 'cloudflare:workers';
import { expect, test } from 'vitest';
import { purge } from '../../worker/purge.ts';
import { addPhoto, listPhotos, trip } from './helpers.ts';

const DAY = 86_400_000;
const now = Date.now();
const count = async (table: string) =>
  (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

test('efface pour de bon après 30 jours, images comprises, mais pas avant', async () => {
  const { papa, lea, album } = await trip();
  const [old, recent, kept] = [
    await addPhoto(papa, album.id),
    await addPhoto(papa, album.id),
    await addPhoto(papa, album.id),
  ];
  const keys = await env.DB.prepare('SELECT album_key, thumb_key FROM photos WHERE id = ?')
    .bind(old)
    .first<{ album_key: string; thumb_key: string }>();
  await env.DB.prepare('INSERT INTO votes VALUES (?, ?, 1, 0)').bind(old, lea.id).run();
  await env.DB.prepare("INSERT INTO photo_vectors VALUES (?, 'AA==')").bind(old).run();
  await env.DB.prepare('UPDATE photos SET deleted_at = ? WHERE id = ?').bind(now - 31 * DAY, old).run();
  await env.DB.prepare('UPDATE photos SET deleted_at = ? WHERE id = ?').bind(now - 29 * DAY, recent).run();

  await purge(env, now);

  const { results } = await env.DB.prepare('SELECT id FROM photos').all<{ id: string }>();
  expect(results.map((row) => row.id).sort()).toEqual([recent, kept].sort());
  expect(await env.PHOTOS.head(keys!.album_key)).toBeNull();
  expect(await env.PHOTOS.head(keys!.thumb_key)).toBeNull();
  expect(await count('votes')).toBe(0);
  expect(await count('photo_vectors')).toBe(0);
  const [visible] = await listPhotos(papa, album.id);
  expect(await env.PHOTOS.head(visible!.albumKey)).not.toBeNull();
});

test("un album supprimé depuis 31 jours s'efface en entier", async () => {
  const { papa, album } = await trip();
  await addPhoto(papa, album.id);
  await env.DB.prepare("INSERT INTO comments (id, album_id, photo_id, day, user_id, text, created_at) VALUES ('c', ?, NULL, '2026-07-15', ?, 'Beau jour', 0)")
    .bind(album.id, papa.id)
    .run();
  await env.DB.prepare('UPDATE albums SET deleted_at = ?').bind(now - 31 * DAY).run();
  await purge(env, now);
  for (const table of ['albums', 'memberships', 'photos', 'comments']) expect(await count(table)).toBe(0);
  expect(await count('users')).toBe(2);
});

test('nettoie les sessions expirées et les vieux échecs de connexion', async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sessions VALUES ('vieille', 'u', ?)").bind(now - 1),
    env.DB.prepare("INSERT INTO sessions VALUES ('valide', 'u', ?)").bind(now + DAY),
    env.DB.prepare("INSERT INTO login_attempts VALUES ('k', ?)").bind(now - DAY),
  ]);
  await purge(env, now);
  expect(await count('sessions')).toBe(1);
  expect(await count('login_attempts')).toBe(0);
});
