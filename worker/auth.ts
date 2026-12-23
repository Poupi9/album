import { type Context, Hono, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { isLocalHost } from '../shared/host.ts';
import { normalizeInviteCode } from '../shared/invite.ts';
import type { User } from '../shared/types.ts';
import { assertNotBlocked, recordFailure } from './attempts.ts';
import { type App, fail, readJson } from './http.ts';
import { hashPassword, verifyPassword } from './password.ts';

const COOKIE = 'album_session';
const SESSION_DAYS = 90;

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(200)
  .pipe(z.email('Cette adresse e-mail est incomplète.'));
const signupBody = z.object({
  email,
  name: z.string().trim().min(1, 'Indique ton prénom.').max(60),
  password: z.string().min(8, 'Le mot de passe doit faire au moins 8 caractères.').max(200),
  code: z.string().max(100).optional(),
});
const loginBody = z.object({ email, password: z.string().max(200) });

const toHex = (bytes: Uint8Array) =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function sha256Hex(text: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

async function openSession(c: Context<App>, userId: string): Promise<void> {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const maxAge = SESSION_DAYS * 86_400;
  await c.env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256Hex(token), userId, Date.now() + maxAge * 1000)
    .run();
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: new URL(c.req.url).protocol === 'https:',
    path: '/',
    maxAge,
  });
}

/**
 * Le site est public : sans ce filtre, n'importe qui pourrait remplir le
 * stockage. Un site en ligne sans code défini reste donc fermé.
 */
async function assertSignupAllowed(c: Context<App>, code: string | undefined): Promise<void> {
  const expected = c.env.SIGNUP_CODE;
  if (!expected && isLocalHost(new URL(c.req.url).hostname)) return;
  const attempts = `signup:${c.req.header('cf-connecting-ip') ?? 'local'}`;
  await assertNotBlocked(c.env.DB, attempts);
  if (expected && code?.trim() === expected) return;
  const invitation = code
    ? await c.env.DB.prepare('SELECT 1 FROM albums WHERE invite_code = ? AND deleted_at IS NULL')
        .bind(normalizeInviteCode(code))
        .first()
    : null;
  if (!invitation) {
    await recordFailure(c.env.DB, attempts);
    fail(403, 'signup_closed', "Il faut un code d'invitation pour créer un compte.");
  }
}

export const requireUser: MiddlewareHandler<App> = async (c, next) => {
  const token = getCookie(c, COOKIE);
  const user = token
    ? await c.env.DB.prepare(
        `SELECT users.id, users.email, users.name FROM sessions
         JOIN users ON users.id = sessions.user_id
         WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
      )
        .bind(await sha256Hex(token), Date.now())
        .first<User>()
    : null;
  if (!user) fail(401, 'signed_out', 'Connecte-toi pour continuer.');
  c.set('user', user);
  await next();
};

export const auth = new Hono<App>()
  .post('/signup', async (c) => {
    const body = await readJson(c, signupBody);
    await assertSignupAllowed(c, body.code);
    const user: User = { id: crypto.randomUUID(), email: body.email, name: body.name };
    const inserted = await c.env.DB.prepare(
      `INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (email) DO NOTHING`,
    )
      .bind(user.id, user.email, user.name, await hashPassword(body.password), Date.now())
      .run();
    if (inserted.meta.changes === 0) {
      fail(409, 'email_taken', 'Un compte existe déjà avec cette adresse. Connecte-toi.');
    }
    await openSession(c, user.id);
    return c.json({ user }, 201);
  })
  .post('/login', async (c) => {
    const body = await readJson(c, loginBody);
    const key = `login:${body.email}`;
    await assertNotBlocked(c.env.DB, key);
    const row = await c.env.DB.prepare('SELECT id, email, name, password_hash FROM users WHERE email = ?')
      .bind(body.email)
      .first<User & { password_hash: string }>();
    if (!row || !(await verifyPassword(body.password, row.password_hash))) {
      await recordFailure(c.env.DB, key);
      fail(401, 'bad_credentials', 'E-mail ou mot de passe incorrect.');
    }
    await openSession(c, row.id);
    return c.json({ user: { id: row.id, email: row.email, name: row.name } });
  })
  .post('/logout', async (c) => {
    const token = getCookie(c, COOKIE);
    if (token) {
      await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
        .bind(await sha256Hex(token))
        .run();
    }
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  })
  .get('/me', requireUser, (c) => c.json({ user: c.get('user'), imageBaseUrl: c.env.IMAGE_BASE_URL }));
