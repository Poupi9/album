import { Hono } from 'hono';
import { z } from 'zod';
import { type App, readJson } from './http.ts';

const pairsBody = z.object({
  pairs: z.array(z.object({ keep: z.string(), remove: z.string() })).max(5000),
});
const restoreBody = z.object({ ids: z.array(z.string()).max(5000) });

/** Monté sous /api/albums/:albumId/photos, derrière requireMember. */
export const duplicates = new Hono<App>()
  .post('/duplicates', async (c) => {
    const { pairs } = await readJson(c, pairsBody);
    const albumId = c.get('album').id;
    const { results } = await c.env.DB.prepare(
      `SELECT id, kept_apart AS keptApart FROM photos
       WHERE id IN (SELECT value FROM json_each(?)) AND album_id = ? AND deleted_at IS NULL`,
    )
      .bind(JSON.stringify(pairs.flatMap(({ keep, remove }) => [keep, remove])), albumId)
      .all<{ id: string; keptApart: number }>();
    const live = new Map(results.map((row) => [row.id, row]));
    const kept = new Set<string>();
    const removed = new Set<string>();
    const valid = pairs.filter(({ keep, remove }) => {
      if (keep === remove || !live.has(keep) || live.get(remove)?.keptApart !== 0) return false;
      if (removed.has(keep) || removed.has(remove) || kept.has(remove)) return false;
      kept.add(keep);
      removed.add(remove);
      return true;
    });
    if (valid.length > 0) {
      const json = JSON.stringify(valid);
      const from = `FROM json_each(?) AS pair`;
      const keep = `json_extract(pair.value, '$.keep')`;
      const remove = `json_extract(pair.value, '$.remove')`;
      await c.env.DB.batch([
        // Quelqu'un qui a voté sur les deux copies garde son vote sur la bonne.
        c.env.DB.prepare(
          `INSERT OR IGNORE INTO votes (photo_id, user_id, value, updated_at)
           SELECT ${keep}, v.user_id, v.value, v.updated_at ${from}
           JOIN votes v ON v.photo_id = ${remove}`,
        ).bind(json),
        c.env.DB.prepare(
          `UPDATE comments SET photo_id = ${keep} ${from} WHERE comments.photo_id = ${remove}`,
        ).bind(json),
        c.env.DB.prepare(
          `UPDATE albums SET cover_photo_id = ${keep} ${from} WHERE albums.cover_photo_id = ${remove}`,
        ).bind(json),
        c.env.DB.prepare(
          `UPDATE photos SET deleted_at = ?, deleted_by = ?, duplicate_of = ${keep} ${from}
           WHERE photos.id = ${remove} AND photos.deleted_at IS NULL`,
        ).bind(Date.now(), c.get('user').id, json),
      ]);
    }
    return c.json({ removed: [...removed] });
  })
  .post('/duplicates/restore', async (c) => {
    const { ids } = await readJson(c, restoreBody);
    await c.env.DB.prepare(
      `UPDATE photos SET deleted_at = NULL, deleted_by = NULL, duplicate_of = NULL, kept_apart = 1
       WHERE id IN (SELECT value FROM json_each(?)) AND album_id = ?
         AND deleted_at IS NOT NULL AND duplicate_of IS NOT NULL`,
    )
      .bind(JSON.stringify(ids), c.get('album').id)
      .run();
    return c.json({ ok: true });
  });
