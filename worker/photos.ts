import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { isUnplaced } from '../shared/arrange.ts';
import { dayBounds, dayOf } from '../shared/days.ts';
import { placeInDay, placePhotos, type Slot } from '../shared/order.ts';
import type { DateSource, Photo, TrashedPhoto } from '../shared/types.ts';
import { findMembership, requireMember } from './albums.ts';
import { arrangement } from './arrange.ts';
import { duplicates } from './duplicates.ts';
import { type App, fail, parse, type PhotoRow, readJson } from './http.ts';

const PAGE_SIZE = 500;
/** Une image ne change jamais : son adresse est tirée au hasard à l'envoi. */
const FOREVER = 'public, max-age=31536000, immutable';
const MAX_ALBUM_BYTES = 8 * 1024 * 1024;
const MAX_THUMB_BYTES = 1024 * 1024;

const metaSchema = z.object({
  fileName: z.string().min(1).max(300),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  phash: z.string().regex(/^[0-9a-f]{16}$/),
  takenAt: z.number().int(),
  takenAtSource: z.enum(['exif', 'filename', 'file']),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  width: z.number().int().positive().max(20_000),
  height: z.number().int().positive().max(20_000),
});

const MIN_TIME = Date.UTC(1900, 0, 1);
const MAX_TIME = Date.UTC(2100, 0, 1);

const spot = z.object({ anchorId: z.string(), side: z.enum(['before', 'after']) });
const moveBody = z.union([
  spot,
  z.object({ at: z.number().int().min(MIN_TIME).max(MAX_TIME) }),
]);

const ids = z.array(z.string()).min(1).max(5000);
const day = z.iso.date().refine((value) => {
  const [start] = dayBounds(value);
  return start >= MIN_TIME && start <= MAX_TIME;
});
const moveTogetherBody = z.union([
  spot.extend({ ids }),
  z.object({ ids, day }, "Cette date n'existe pas."),
]);

/** Les adresses d'images sont publiques : le nom doit être impossible à deviner. */
const newImageKey = () =>
  [...crypto.getRandomValues(new Uint8Array(16))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

async function readJpeg(file: File | string | null, maxBytes: number): Promise<ArrayBuffer> {
  if (!(file instanceof File)) fail(400, 'invalid', "L'image est absente de l'envoi.");
  if (file.size > maxBytes) fail(413, 'too_large', 'Cette image est trop lourde.');
  const bytes = await file.arrayBuffer();
  const [a, b, c] = new Uint8Array(bytes, 0, Math.min(3, bytes.byteLength));
  if (a !== 0xff || b !== 0xd8 || c !== 0xff) fail(400, 'not_jpeg', "Ce fichier n'est pas une photo JPEG.");
  return bytes;
}

function parseMeta(value: File | string | null) {
  try {
    return parse(metaSchema, JSON.parse(String(value)));
  } catch {
    fail(400, 'invalid', 'Les informations de la photo sont incomplètes.');
  }
}

function parseCursor(cursor: string | undefined): [number, string] {
  if (!cursor) return [Number.MIN_SAFE_INTEGER, ''];
  const match = /^(-?\d+)_([\w-]+)$/.exec(cursor);
  if (!match) fail(400, 'invalid', 'Cette page de photos est introuvable.');
  return [Number(match[1]), match[2]!];
}

type DaySlot = Slot & { source: DateSource; aiPlaced: 0 | 1 };

async function slotsOf(db: D1Database, albumId: string, day: string): Promise<DaySlot[]> {
  const { results } = await db
    .prepare(
      `SELECT id, sort_at AS sortAt, taken_at_source AS source, ai_placed AS aiPlaced FROM photos
       WHERE album_id = ? AND deleted_at IS NULL AND sort_at BETWEEN ? AND ?`,
    )
    .bind(albumId, ...dayBounds(day))
    .all<DaySlot>();
  return results;
}

/** Les positions à changer pour poser ces photos, dans cet ordre, à côté d'une autre. */
async function findSpot(
  db: D1Database,
  albumId: string,
  ids: string[],
  { anchorId, side }: z.infer<typeof spot>,
): Promise<Slot[]> {
  const anchor = await db
    .prepare('SELECT sort_at FROM photos WHERE id = ? AND album_id = ? AND deleted_at IS NULL')
    .bind(anchorId, albumId)
    .first<{ sort_at: number }>();
  if (!anchor) fail(404, 'not_found', "La photo voisine n'est plus là. Recharge la page.");
  return placePhotos(await slotsOf(db, albumId, dayOf(anchor.sort_at)), ids, anchorId, side);
}

function photoGuard(state: 'live' | 'deleted'): MiddlewareHandler<App> {
  return async (c, next) => {
    const photo = await c.env.DB.prepare('SELECT * FROM photos WHERE id = ?')
      .bind(c.req.param('photoId') ?? '')
      .first<PhotoRow>();
    const album = photo && (await findMembership(c.env.DB, photo.album_id, c.get('user').id));
    if (!photo || !album || (photo.deleted_at !== null) !== (state === 'deleted')) {
      fail(404, 'not_found', "Cette photo n'existe plus, ou tu n'y as pas accès.");
    }
    c.set('photo', photo);
    c.set('album', album);
    c.set('role', album.role);
    await next();
  };
}

/** Photo visible et personne membre de son album, sinon 404. */
export const requirePhoto = photoGuard('live');

/** Monté sous /api/albums/:albumId/photos */
export const albumPhotos = new Hono<App>()
  .use(requireMember)
  .route('/', arrangement)
  .route('/', duplicates)
  .post('/move', async (c) => {
    const target = await readJson(c, moveTogetherBody);
    const albumId = c.get('album').id;
    const { results } = await c.env.DB.prepare(
      `SELECT id FROM photos
       WHERE id IN (SELECT value FROM json_each(?)) AND album_id = ? AND deleted_at IS NULL`,
    )
      .bind(JSON.stringify(target.ids), albumId)
      .all<{ id: string }>();
    const live = new Set(results.map((row) => row.id));
    let moved = target.ids.filter((id) => live.has(id));
    let changed: Slot[];
    if ('day' in target) {
      const slots = await slotsOf(c.env.DB, albumId, target.day);
      // Une photo déjà rangée dans cette journée garde sa place.
      const settled = new Set(
        slots
          .filter(({ source, aiPlaced }) => !isUnplaced({ takenAtSource: source, aiPlaced }))
          .map(({ id }) => id),
      );
      moved = moved.filter((id) => !settled.has(id));
      changed = placeInDay(slots, moved, target.day);
    } else {
      changed = await findSpot(c.env.DB, albumId, moved, target);
    }
    if (changed.length > 0) {
      await c.env.DB.batch([
        c.env.DB.prepare(
          `UPDATE photos SET sort_at = json_extract(slot.value, '$.sortAt')
           FROM json_each(?) AS slot WHERE photos.id = json_extract(slot.value, '$.id')`,
        ).bind(JSON.stringify(changed)),
        c.env.DB.prepare(
          `UPDATE photos SET taken_at_source = 'manual', ai_placed = 0
           WHERE id IN (SELECT value FROM json_each(?))`,
        ).bind(JSON.stringify(moved)),
      ]);
    }
    return c.json({ changed });
  })
  .get('/', async (c) => {
    const [sortAt, id] = parseCursor(c.req.query('cursor'));
    const { results } = await c.env.DB.prepare(
      `SELECT p.id, p.uploader_id AS uploaderId, p.file_name AS fileName, p.taken_at AS takenAt,
         p.taken_at_source AS takenAtSource, p.sort_at AS sortAt, p.ai_placed AS aiPlaced,
         p.kept_apart AS keptApart, p.lat, p.lng, p.width, p.height,
         p.album_key AS albumKey, p.thumb_key AS thumbKey, p.phash,
         COUNT(CASE WHEN v.value = 1 THEN 1 END) AS likes,
         COUNT(CASE WHEN v.value = -1 THEN 1 END) AS dislikes,
         (SELECT COUNT(DISTINCT COALESCE(group_id, id)) FROM comments WHERE photo_id = p.id) AS commentCount,
         MAX(CASE WHEN v.user_id = ? THEN v.value END) AS myVote
       FROM photos p LEFT JOIN votes v ON v.photo_id = p.id
       WHERE p.album_id = ? AND p.deleted_at IS NULL AND (p.sort_at, p.id) > (?, ?)
       GROUP BY p.sort_at, p.id
       ORDER BY p.sort_at, p.id LIMIT ?`,
    )
      .bind(c.get('user').id, c.get('album').id, sortAt, id, PAGE_SIZE + 1)
      .all<Photo>();
    const photos = results.slice(0, PAGE_SIZE);
    const last = photos.at(-1);
    const nextCursor = results.length > PAGE_SIZE && last ? `${last.sortAt}_${last.id}` : null;
    return c.json({ photos, nextCursor });
  })
  .get('/hashes', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT content_hash AS hash FROM photos
       WHERE album_id = ? AND uploader_id = ?
         AND (deleted_at IS NULL OR duplicate_of IS NOT NULL OR deleted_by <> uploader_id)`,
    )
      .bind(c.get('album').id, c.get('user').id)
      .all<{ hash: string }>();
    return c.json({ hashes: results.map((row) => row.hash) });
  })
  .get('/trash', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT p.id, p.file_name AS fileName, p.thumb_key AS thumbKey, p.deleted_at AS deletedAt,
         u.name AS deletedByName, p.duplicate_of IS NOT NULL AS duplicate
       FROM photos p LEFT JOIN users u ON u.id = COALESCE(p.deleted_by, p.uploader_id)
       WHERE p.album_id = ?1 AND (p.uploader_id = ?2 OR p.deleted_by = ?2) AND p.deleted_at IS NOT NULL
       ORDER BY p.deleted_at DESC`,
    )
      .bind(c.get('album').id, c.get('user').id)
      .all<TrashedPhoto>();
    return c.json({ photos: results });
  })
  .post('/', async (c) => {
    const form = await c.req.formData().catch(() => null);
    if (!form) fail(400, 'invalid', "L'envoi est incomplet.");
    const meta = parseMeta(form.get('meta'));
    const albumId = c.get('album').id;
    const userId = c.get('user').id;

    const findSame = () =>
      c.env.DB.prepare(
        `SELECT id, deleted_at,
           duplicate_of IS NOT NULL OR (deleted_by IS NOT NULL AND deleted_by <> uploader_id) AS settled
         FROM photos
         WHERE album_id = ? AND uploader_id = ? AND content_hash = ?`,
      )
        .bind(albumId, userId, meta.contentHash)
        .first<{ id: string; deleted_at: number | null; settled: number }>();

    const same = await findSame();
    if (same) {
      // Un doublon, ou une photo retirée par quelqu'un d'autre, ne revient pas
      // parce que son auteur renvoie tout son dossier.
      if (same.deleted_at === null || same.settled) {
        return c.json({ id: same.id, status: 'duplicate' });
      }
      // Le même fichier peut être mieux lu qu'au premier envoi. Une date
      // corrigée à la main reste prioritaire.
      await c.env.DB.prepare(
        `UPDATE photos SET deleted_at = NULL, deleted_by = NULL, ai_placed = 0, lat = ?1, lng = ?2,
           taken_at = CASE taken_at_source WHEN 'manual' THEN taken_at ELSE ?3 END,
           sort_at = CASE taken_at_source WHEN 'manual' THEN sort_at ELSE ?3 END,
           taken_at_source = CASE taken_at_source WHEN 'manual' THEN 'manual' ELSE ?4 END
         WHERE id = ?5`,
      )
        .bind(meta.lat ?? null, meta.lng ?? null, meta.takenAt, meta.takenAtSource, same.id)
        .run();
      return c.json({ id: same.id, status: 'restored' });
    }

    const [albumImage, thumbImage] = await Promise.all([
      readJpeg(form.get('album'), MAX_ALBUM_BYTES),
      readJpeg(form.get('thumb'), MAX_THUMB_BYTES),
    ]);
    const id = crypto.randomUUID();
    const keys = [newImageKey(), newImageKey()] as const;
    const httpMetadata = { contentType: 'image/jpeg', cacheControl: FOREVER };
    try {
      await Promise.all([
        c.env.PHOTOS.put(keys[0], albumImage, { httpMetadata }),
        c.env.PHOTOS.put(keys[1], thumbImage, { httpMetadata }),
      ]);
      const inserted = await c.env.DB.prepare(
        `INSERT INTO photos (id, album_id, uploader_id, file_name, content_hash, phash, taken_at,
           taken_at_source, sort_at, lat, lng, width, height, album_key, thumb_key, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      )
        .bind(
          id,
          albumId,
          userId,
          meta.fileName,
          meta.contentHash,
          meta.phash,
          meta.takenAt,
          meta.takenAtSource,
          meta.takenAt,
          meta.lat ?? null,
          meta.lng ?? null,
          meta.width,
          meta.height,
          keys[0],
          keys[1],
          Date.now(),
        )
        .run();
      if (inserted.meta.changes === 0) {
        // Le même fichier est arrivé deux fois en même temps.
        await c.env.PHOTOS.delete([...keys]);
        return c.json({ id: (await findSame())!.id, status: 'duplicate' });
      }
    } catch (error) {
      // La base a pu enregistrer la photo sans que la réponse nous parvienne.
      // Dans le doute on garde les images : deux fichiers orphelins ne gênent
      // personne, une photo sans image est perdue.
      const row = await c.env.DB.prepare('SELECT 1 FROM photos WHERE id = ?').bind(id).first();
      if (!row) await c.env.PHOTOS.delete([...keys]);
      throw error;
    }
    return c.json({ id, status: 'created' }, 201);
  });

/** Monté sous /api/photos */
export const photos = new Hono<App>()
  .delete('/:photoId', requirePhoto, async (c) => {
    await c.env.DB.prepare('UPDATE photos SET deleted_at = ?, deleted_by = ? WHERE id = ?')
      .bind(Date.now(), c.get('user').id, c.get('photo').id)
      .run();
    return c.json({ ok: true });
  })
  .post('/:photoId/restore', photoGuard('deleted'), async (c) => {
    const { id, uploader_id, deleted_by } = c.get('photo');
    if (![uploader_id, deleted_by].includes(c.get('user').id)) {
      fail(403, 'not_yours', "Seule la personne qui a envoyé ou supprimé la photo peut la restaurer.");
    }
    await c.env.DB.prepare(
      `UPDATE photos SET deleted_at = NULL, deleted_by = NULL, duplicate_of = NULL,
         kept_apart = CASE WHEN duplicate_of IS NULL THEN kept_apart ELSE 1 END WHERE id = ?`,
    )
      .bind(id)
      .run();
    return c.json({ ok: true });
  })
  .post('/:photoId/move', requirePhoto, async (c) => {
    const body = await readJson(c, moveBody);
    const photo = c.get('photo');
    let changed: Slot[];
    if ('at' in body) {
      changed = [{ id: photo.id, sortAt: body.at }];
    } else {
      changed = await findSpot(c.env.DB, photo.album_id, [photo.id], body);
    }
    if (changed.length > 0) {
      await c.env.DB.batch([
        ...changed.map((slot) =>
          c.env.DB.prepare('UPDATE photos SET sort_at = ? WHERE id = ?').bind(slot.sortAt, slot.id),
        ),
        c.env.DB.prepare("UPDATE photos SET taken_at_source = 'manual', ai_placed = 0 WHERE id = ?").bind(photo.id),
      ]);
    }
    return c.json({ changed });
  });

/** Monté sous /img. Sert les images tant qu'aucun domaine public R2 n'est relié. */
export const images = new Hono<App>().get('/:key', async (c) => {
  const object = await c.env.PHOTOS.get(c.req.param('key'));
  if (!object) fail(404, 'not_found', 'Image introuvable.');
  return c.body(object.body, 200, {
    'content-type': 'image/jpeg',
    'cache-control': FOREVER,
    'x-content-type-options': 'nosniff',
    etag: object.httpEtag,
  });
});
