import { type Context, Hono } from 'hono';
import type { Invitation } from '../shared/types.ts';
import { addMember } from './albums.ts';
import { requireUser } from './auth.ts';
import { type App, fail } from './http.ts';

type Row = Invitation & { id: string };

async function findInvitation(c: Context<App>): Promise<Row> {
  const row = await c.env.DB.prepare(
    `SELECT a.id, a.title, a.theme, u.name AS "from" FROM albums a JOIN users u ON u.id = a.creator_id
     WHERE a.invite_token = ? AND a.deleted_at IS NULL`,
  )
    .bind(c.req.param('token') ?? '')
    .first<Row>();
  if (!row) fail(404, 'bad_invite', "Ce lien d'invitation ne marche plus. Demande au groupe de t'envoyer le nouveau.");
  return row;
}

/**
 * Monté sous /api/invitations. Le lien contient 128 bits tirés au hasard : l'avoir
 * suffit pour voir le titre de l'album, et pour y entrer avec un compte.
 */
export const invitations = new Hono<App>()
  .get('/:token', async (c) => {
    const { title, theme, from } = await findInvitation(c);
    return c.json({ invitation: { title, theme, from } });
  })
  .post('/:token/join', requireUser, async (c) => {
    const { id } = await findInvitation(c);
    await addMember(c.env.DB, id, c.get('user').id);
    return c.json({ albumId: id });
  });
