import type { Env } from './http.ts';

const RETENTION_MS = 30 * 86_400_000;
const ATTEMPTS_MS = 15 * 60_000;
/** Deux images par photo, et R2 efface au plus 1 000 objets par appel. */
const PHOTOS_PER_ROUND = 500;
/** Reste loin des 50 sous-requêtes du plan gratuit ; le reste attend demain. */
const MAX_ROUNDS = 8;

/** Efface pour de bon ce qui est à la corbeille depuis plus de 30 jours. */
export async function purge(env: Pick<Env, 'DB' | 'PHOTOS'>, now: number): Promise<void> {
  const limit = now - RETENTION_MS;

  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    env.DB.prepare('DELETE FROM login_attempts WHERE at <= ?').bind(now - ATTEMPTS_MS),
  ]);

  for (let round = 0; ; round++) {
    if (round === MAX_ROUNDS) return;
    const { results } = await env.DB.prepare(
      `SELECT id, album_key, thumb_key FROM photos
       WHERE deleted_at < ?1 OR album_id IN (SELECT id FROM albums WHERE deleted_at < ?1)
       LIMIT ?2`,
    )
      .bind(limit, PHOTOS_PER_ROUND)
      .all<{ id: string; album_key: string; thumb_key: string }>();
    if (results.length === 0) break;

    // Les images d'abord : si la suite échoue, la ligne reste et on recommence demain.
    await env.PHOTOS.delete(results.flatMap((row) => [row.album_key, row.thumb_key]));
    const ids = JSON.stringify(results.map((row) => row.id));
    const inIds = 'IN (SELECT value FROM json_each(?))';
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM votes WHERE photo_id ${inIds}`).bind(ids),
      env.DB.prepare(`DELETE FROM comments WHERE photo_id ${inIds}`).bind(ids),
      env.DB.prepare(`DELETE FROM photo_vectors WHERE photo_id ${inIds}`).bind(ids),
      env.DB.prepare(`DELETE FROM photos WHERE id ${inIds}`).bind(ids),
    ]);
  }

  const expired = 'IN (SELECT id FROM albums WHERE deleted_at < ?)';
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM comments WHERE album_id ${expired}`).bind(limit),
    env.DB.prepare(`DELETE FROM memberships WHERE album_id ${expired}`).bind(limit),
    env.DB.prepare('DELETE FROM albums WHERE deleted_at < ?').bind(limit),
  ]);
}
