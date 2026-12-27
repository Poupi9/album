import { type Context, Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { INVITE_ALPHABET, INVITE_LENGTH, normalizeInviteCode } from '../shared/invite.ts';
import { type AlbumDetail, type AlbumSummary, type Member, type Role, THEMES } from '../shared/types.ts';
import { assertNotBlocked, recordAttempt } from './attempts.ts';
import { type AlbumRow, type App, fail, readJson } from './http.ts';
import { hashPassword, verifyPassword } from './password.ts';

const date = z.iso.date("Cette date n'existe pas.").nullable();
const title = z.string().trim().min(1, "Donne un titre à l'album.").max(120);
const theme = z.enum(THEMES, 'Choisis un thème dans la liste.');
const password = z.string().min(4, 'Le mot de passe doit faire au moins 4 caractères.').max(200);

const createBody = z.object({
  title,
  theme,
  password,
  startDate: date.default(null),
  endDate: date.default(null),
});
const updateBody = z
  .object({ title, theme, password, startDate: date, endDate: date })
  .partial();
const coverBody = z.object({ photoId: z.string().nullable() });
const joinBody = z.object({ code: z.string().max(100), password: z.string().max(200) });

function assertDatesInOrder(start: string | null, end: string | null): void {
  if (start && end && end < start) {
    fail(400, 'invalid', 'La fin du voyage est avant son début.');
  }
}

function newInviteCode(): string {
  // 256 n'est pas un multiple de 31 ; le léger biais est sans effet ici, car
  // l'album est aussi protégé par son mot de passe.
  return [...crypto.getRandomValues(new Uint8Array(INVITE_LENGTH))]
    .map((byte) => INVITE_ALPHABET[byte % INVITE_ALPHABET.length])
    .join('');
}

/** Impossible à deviner : le lien fait entrer à lui seul. */
const newInviteToken = () =>
  [...crypto.getRandomValues(new Uint8Array(16))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

const SUMMARY_SQL = `
  SELECT a.id, a.title, a.start_date AS startDate, a.end_date AS endDate, a.theme, m.role,
    (SELECT COUNT(*) FROM memberships WHERE album_id = a.id) AS memberCount,
    (SELECT COUNT(*) FROM photos WHERE album_id = a.id AND deleted_at IS NULL) AS photoCount,
    (SELECT COUNT(*) FROM votes v JOIN photos p ON p.id = v.photo_id
      WHERE v.user_id = m.user_id AND p.album_id = a.id AND p.deleted_at IS NULL) AS seenCount,
    COALESCE((SELECT thumb_key FROM photos WHERE id = a.cover_photo_id AND deleted_at IS NULL),
      (SELECT p.thumb_key FROM photos p LEFT JOIN votes v ON v.photo_id = p.id
      WHERE p.album_id = a.id AND p.deleted_at IS NULL
      GROUP BY p.id ORDER BY COALESCE(SUM(v.value), 0) DESC, p.sort_at, p.id LIMIT 1)) AS coverKey
  FROM albums a JOIN memberships m ON m.album_id = a.id
  WHERE m.user_id = ? AND a.deleted_at IS NULL`;

type Tally = { id: string; n: number };

/**
 * Les photos ne sont parcourues que deux fois, quel que soit le nombre de
 * membres : l'offre gratuite de D1 compte chaque ligne lue.
 */
async function albumDetail(c: Context<App>, album: AlbumRow): Promise<AlbumDetail> {
  const me = c.get('user').id;
  const [people, sent, seen] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT u.id, u.name, m.role FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.album_id = ? ORDER BY m.joined_at, m.rowid`,
    ).bind(album.id),
    c.env.DB.prepare(
      `SELECT uploader_id AS id, COUNT(*) AS n FROM photos
       WHERE album_id = ? AND deleted_at IS NULL GROUP BY uploader_id`,
    ).bind(album.id),
    c.env.DB.prepare(
      `SELECT v.user_id AS id, COUNT(*) AS n FROM photos p JOIN votes v ON v.photo_id = p.id
       WHERE p.album_id = ? AND p.deleted_at IS NULL GROUP BY v.user_id`,
    ).bind(album.id),
  ]);
  const tally = (rows: unknown[]) => new Map((rows as Tally[]).map(({ id, n }) => [id, n]));
  const sentBy = tally(sent!.results);
  const seenBy = tally(seen!.results);
  const members = (people!.results as Pick<Member, 'id' | 'name' | 'role'>[]).map((member) => ({
    ...member,
    photoCount: sentBy.get(member.id) ?? 0,
    seenCount: seenBy.get(member.id) ?? 0,
  }));
  return {
    id: album.id,
    title: album.title,
    startDate: album.start_date,
    endDate: album.end_date,
    theme: album.theme,
    role: members.find((member) => member.id === me)!.role,
    memberCount: members.length,
    photoCount: [...sentBy.values()].reduce((sum, n) => sum + n, 0),
    seenCount: seenBy.get(me) ?? 0,
    inviteCode: album.invite_code,
    inviteToken: album.invite_token,
    members,
    coverPhotoId: album.cover_photo_id,
  };
}

export async function findMembership(
  db: D1Database,
  albumId: string,
  userId: string,
): Promise<(AlbumRow & { role: Role }) | null> {
  return db
    .prepare(
      `SELECT a.*, m.role FROM albums a
       JOIN memberships m ON m.album_id = a.id AND m.user_id = ?
       WHERE a.id = ? AND a.deleted_at IS NULL`,
    )
    .bind(userId, albumId)
    .first();
}

/** Sans effet pour une personne déjà membre : elle garde son rôle. */
export async function addMember(db: D1Database, albumId: string, userId: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO memberships (album_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)
       ON CONFLICT DO NOTHING`,
    )
    .bind(albumId, userId, Date.now())
    .run();
}

/** 404 et non 403 : un non-membre ne doit pas apprendre que l'album existe. */
export const requireMember: MiddlewareHandler<App> = async (c, next) => {
  const album = await findMembership(c.env.DB, c.req.param('albumId') ?? '', c.get('user').id);
  if (!album) fail(404, 'not_found', "Cet album n'existe pas, ou tu n'en fais pas partie.");
  c.set('album', album);
  c.set('role', album.role);
  await next();
};

const requireCreator: MiddlewareHandler<App> = async (c, next) => {
  if (c.get('role') !== 'creator') {
    fail(403, 'creator_only', "Seule la personne qui a créé l'album peut faire ça.");
  }
  await next();
};

/** Monté sous /api/albums, derrière requireUser. */
export const albums = new Hono<App>()
  .get('/', async (c) => {
    const { results } = await c.env.DB.prepare(
      `${SUMMARY_SQL} ORDER BY COALESCE(a.start_date, '') DESC, a.created_at DESC`,
    )
      .bind(c.get('user').id)
      .all<AlbumSummary>();
    return c.json({ albums: results });
  })
  .post('/', async (c) => {
    const body = await readJson(c, createBody);
    assertDatesInOrder(body.startDate, body.endDate);
    const now = Date.now();
    const album: AlbumRow = {
      id: crypto.randomUUID(),
      title: body.title,
      start_date: body.startDate,
      end_date: body.endDate,
      theme: body.theme,
      invite_code: newInviteCode(),
      invite_token: newInviteToken(),
      password_hash: await hashPassword(body.password),
      cover_photo_id: null,
      creator_id: c.get('user').id,
      created_at: now,
    };
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO albums (id, title, start_date, end_date, theme, invite_code, invite_token,
           password_hash, creator_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        album.id,
        album.title,
        album.start_date,
        album.end_date,
        album.theme,
        album.invite_code,
        album.invite_token,
        album.password_hash,
        album.creator_id,
        now,
      ),
      c.env.DB.prepare(
        "INSERT INTO memberships (album_id, user_id, role, joined_at) VALUES (?, ?, 'creator', ?)",
      ).bind(album.id, album.creator_id, now),
    ]);
    return c.json({ album: await albumDetail(c, album) }, 201);
  })
  .post('/join', async (c) => {
    const body = await readJson(c, joinBody);
    const key = `join:${c.get('user').id}`;
    await assertNotBlocked(c.env.DB, key);
    const album = await c.env.DB.prepare(
      'SELECT id, password_hash FROM albums WHERE invite_code = ? AND deleted_at IS NULL',
    )
      .bind(normalizeInviteCode(body.code))
      .first<{ id: string; password_hash: string }>();
    if (!album || !(await verifyPassword(body.password, album.password_hash))) {
      await recordAttempt(c.env.DB, key);
      fail(401, 'bad_invite', "Code ou mot de passe d'album incorrect.");
    }
    await addMember(c.env.DB, album.id, c.get('user').id);
    return c.json({ albumId: album.id });
  })
  .get('/:albumId', requireMember, async (c) => c.json({ album: await albumDetail(c, c.get('album')) }))
  .patch('/:albumId', requireMember, requireCreator, async (c) => {
    const body = await readJson(c, updateBody);
    const current = c.get('album');
    const next: AlbumRow = {
      ...current,
      title: body.title ?? current.title,
      theme: body.theme ?? current.theme,
      start_date: body.startDate === undefined ? current.start_date : body.startDate,
      end_date: body.endDate === undefined ? current.end_date : body.endDate,
      password_hash: body.password ? await hashPassword(body.password) : current.password_hash,
      // Changer le mot de passe sert à fermer la porte : l'ancien lien doit s'arrêter aussi.
      invite_token: body.password ? newInviteToken() : current.invite_token,
    };
    assertDatesInOrder(next.start_date, next.end_date);
    await c.env.DB.prepare(
      `UPDATE albums SET title = ?, theme = ?, start_date = ?, end_date = ?, password_hash = ?,
         invite_token = ? WHERE id = ?`,
    )
      .bind(
        next.title,
        next.theme,
        next.start_date,
        next.end_date,
        next.password_hash,
        next.invite_token,
        next.id,
      )
      .run();
    return c.json({ album: await albumDetail(c, next) });
  })
  .put('/:albumId/cover', requireMember, async (c) => {
    const { photoId } = await readJson(c, coverBody);
    const albumId = c.get('album').id;
    if (photoId !== null) {
      const photo = await c.env.DB.prepare(
        'SELECT 1 FROM photos WHERE id = ? AND album_id = ? AND deleted_at IS NULL',
      )
        .bind(photoId, albumId)
        .first();
      if (!photo) fail(404, 'not_found', "Cette photo n'est plus dans l'album.");
    }
    await c.env.DB.prepare('UPDATE albums SET cover_photo_id = ? WHERE id = ?').bind(photoId, albumId).run();
    return c.json({ ok: true });
  })
  .delete('/:albumId', requireMember, requireCreator, async (c) => {
    await c.env.DB.prepare('UPDATE albums SET deleted_at = ? WHERE id = ?')
      .bind(Date.now(), c.get('album').id)
      .run();
    return c.json({ ok: true });
  });
