import { type Context, Hono } from 'hono';
import { z } from 'zod';
import { encodeVector } from '../shared/arrange.ts';
import { type App, fail, readJson } from './http.ts';

const MODEL = '@cf/google/embeddinggemma-2';

/** Huit images par demande : reste sous les 10 ms de calcul du plan gratuit. */
const vectorsBody = z.object({ ids: z.array(z.string()).min(1).max(8) });
const arrangeBody = z.object({
  placements: z
    .array(
      z.object({
        id: z.string(),
        sortAt: z.number().int().min(Date.UTC(1900, 0, 1)).max(Date.UTC(2100, 0, 1)),
      }),
    )
    .max(5000),
});

async function readScenes(c: Context<App>, thumbKeys: string[]): Promise<string[]> {
  const images = await Promise.all(
    thumbKeys.map(async (key) => {
      const object = await c.env.PHOTOS.get(key);
      if (!object) fail(404, 'not_found', 'Image introuvable.');
      return `data:image/jpeg;base64,${new Uint8Array(await object.arrayBuffer()).toBase64()}`;
    }),
  );
  try {
    const { data } = (await c.env.AI.run(MODEL, {
      messages: images.map((url) => [
        { role: 'user', content: [{ type: 'image_url', image_url: { url } }] },
      ]),
    })) as { data: { embedding: number[] }[] };
    return data.map(({ embedding }) => encodeVector(embedding));
  } catch (error) {
    console.error(error);
    fail(503, 'ai_unavailable', "L'IA ne répond pas pour le moment. Réessaie plus tard.");
  }
}

/** Monté sous /api/albums/:albumId/photos, derrière requireMember. */
export const arrangement = new Hono<App>()
  .get('/vectors', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT v.photo_id AS id, v.vector FROM photos p JOIN photo_vectors v ON v.photo_id = p.id
       WHERE p.album_id = ? AND p.deleted_at IS NULL`,
    )
      .bind(c.get('album').id)
      .all<{ id: string; vector: string }>();
    return c.json({ vectors: results });
  })
  .post('/vectors', async (c) => {
    const { ids } = await readJson(c, vectorsBody);
    const { results } = await c.env.DB.prepare(
      `SELECT p.id, p.thumb_key AS thumbKey, v.vector
       FROM photos p LEFT JOIN photo_vectors v ON v.photo_id = p.id
       WHERE p.id IN (SELECT value FROM json_each(?)) AND p.album_id = ? AND p.deleted_at IS NULL`,
    )
      .bind(JSON.stringify(ids), c.get('album').id)
      .all<{ id: string; thumbKey: string; vector: string | null }>();
    const missing = results.filter((row) => row.vector === null);
    if (missing.length > 0) {
      const vectors = await readScenes(c, missing.map((row) => row.thumbKey));
      missing.forEach((row, i) => (row.vector = vectors[i]!));
      await c.env.DB.batch(
        missing.map((row) =>
          c.env.DB.prepare('INSERT OR REPLACE INTO photo_vectors (photo_id, vector) VALUES (?, ?)').bind(
            row.id,
            row.vector,
          ),
        ),
      );
    }
    return c.json({ vectors: results.map(({ id, vector }) => ({ id, vector })) });
  })
  .post('/arrange', async (c) => {
    const { placements } = await readJson(c, arrangeBody);
    const updated = await c.env.DB.prepare(
      `UPDATE photos SET sort_at = json_extract(slot.value, '$.sortAt'), ai_placed = 1
       FROM json_each(?) AS slot
       WHERE photos.id = json_extract(slot.value, '$.id') AND photos.album_id = ?
         AND photos.taken_at_source = 'file' AND photos.ai_placed = 0`,
    )
      .bind(JSON.stringify(placements), c.get('album').id)
      .run();
    return c.json({ placed: updated.meta.changes });
  })
  .delete('/arrange', async (c) => {
    await c.env.DB.prepare(
      'UPDATE photos SET sort_at = taken_at, ai_placed = 0 WHERE album_id = ? AND ai_placed = 1',
    )
      .bind(c.get('album').id)
      .run();
    return c.json({ ok: true });
  });
