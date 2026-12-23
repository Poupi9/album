import { type Context, Hono } from 'hono';
import { z } from 'zod';
import type { Comment } from '../shared/types.ts';
import { findMembership, requireMember } from './albums.ts';
import { type App, fail, readJson } from './http.ts';
import { requirePhoto } from './photos.ts';

const voteBody = z.object({
  value: z.union([z.literal(-1), z.literal(0), z.literal(1), z.null()], 'Ce vote est invalide.'),
});
const text = z
  .string()
  .trim()
  .min(1, 'Écris quelque chose avant d’envoyer.')
  .max(2000, 'Ce texte est trop long : 2 000 caractères au maximum.');
const photoCommentBody = z.object({ text });
const dayCommentBody = z.object({ text, day: z.iso.date("Ce jour n'existe pas.") });

const COMMENT_SQL = `
  SELECT c.id, c.user_id AS userId, u.name AS userName, c.text, c.day, c.created_at AS createdAt
  FROM comments c JOIN users u ON u.id = c.user_id`;

async function addComment(
  c: Context<App>,
  target: { photoId: string | null; day: string | null },
  content: string,
): Promise<Comment> {
  const user = c.get('user');
  const comment: Comment = {
    id: crypto.randomUUID(),
    userId: user.id,
    userName: user.name,
    text: content,
    day: target.day,
    createdAt: Date.now(),
  };
  await c.env.DB.prepare(
    `INSERT INTO comments (id, album_id, photo_id, day, user_id, text, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(comment.id, c.get('album').id, target.photoId, target.day, user.id, content, comment.createdAt)
    .run();
  return comment;
}

/** Monté sous /api/photos */
export const photoFeedback = new Hono<App>()
  .put('/:photoId/vote', requirePhoto, async (c) => {
    const { value } = await readJson(c, voteBody);
    const keys = [c.get('photo').id, c.get('user').id] as const;
    if (value === null) {
      await c.env.DB.prepare('DELETE FROM votes WHERE photo_id = ? AND user_id = ?').bind(...keys).run();
    } else {
      await c.env.DB.prepare(
        `INSERT INTO votes (photo_id, user_id, value, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (photo_id, user_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
        .bind(...keys, value, Date.now())
        .run();
    }
    return c.json({ ok: true });
  })
  .get('/:photoId/comments', requirePhoto, async (c) => {
    const { results } = await c.env.DB.prepare(`${COMMENT_SQL} WHERE c.photo_id = ? ORDER BY c.created_at, c.id`)
      .bind(c.get('photo').id)
      .all<Comment>();
    return c.json({ comments: results });
  })
  .post('/:photoId/comments', requirePhoto, async (c) => {
    const body = await readJson(c, photoCommentBody);
    const comment = await addComment(c, { photoId: c.get('photo').id, day: null }, body.text);
    return c.json({ comment }, 201);
  });

/** Monté sous /api/albums/:albumId/day-comments */
export const dayComments = new Hono<App>()
  .use(requireMember)
  .get('/', async (c) => {
    const { results } = await c.env.DB.prepare(
      `${COMMENT_SQL} WHERE c.album_id = ? AND c.day IS NOT NULL ORDER BY c.day, c.created_at, c.id`,
    )
      .bind(c.get('album').id)
      .all<Comment>();
    return c.json({ comments: results });
  })
  .post('/', async (c) => {
    const body = await readJson(c, dayCommentBody);
    return c.json({ comment: await addComment(c, { photoId: null, day: body.day }, body.text) }, 201);
  });

/** Monté sous /api/comments */
export const comments = new Hono<App>().delete('/:commentId', async (c) => {
  const userId = c.get('user').id;
  const comment = await c.env.DB.prepare('SELECT id, album_id, user_id FROM comments WHERE id = ?')
    .bind(c.req.param('commentId'))
    .first<{ id: string; album_id: string; user_id: string }>();
  if (!comment || !(await findMembership(c.env.DB, comment.album_id, userId))) {
    fail(404, 'not_found', "Ce commentaire n'existe plus.");
  }
  if (comment.user_id !== userId) {
    fail(403, 'author_only', 'Tu peux supprimer seulement tes propres commentaires.');
  }
  await c.env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(comment.id).run();
  return c.json({ ok: true });
});
