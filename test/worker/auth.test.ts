import { env } from 'cloudflare:workers';
import { describe, expect, test } from 'vitest';
import { hashPassword, verifyPassword } from '../../worker/password.ts';
import { Client, PASSWORD, signUp } from './helpers.ts';

const account = { email: 'papa@exemple.fr', name: 'Papa', password: PASSWORD };

describe('mots de passe', () => {
  test('le même mot de passe donne deux hachages différents, tous deux valides', async () => {
    const [a, b] = await Promise.all([hashPassword('soleil-levant'), hashPassword('soleil-levant')]);
    expect(a).toMatch(/^pbkdf2\$50000\$/);
    expect(a).not.toBe(b);
    expect(await verifyPassword('soleil-levant', a)).toBe(true);
    expect(await verifyPassword('soleil-levant', b)).toBe(true);
  });

  test('un mauvais mot de passe est refusé', async () => {
    expect(await verifyPassword('autre', await hashPassword('soleil-levant'))).toBe(false);
  });

  test("un hachage fait avec un autre nombre de tours se vérifie toujours", async () => {
    expect(await verifyPassword('soleil-levant', await hashPassword('soleil-levant', 1000))).toBe(true);
  });

  test('un hachage illisible est refusé sans planter', async () => {
    expect(await verifyPassword('x', 'nimporte-quoi')).toBe(false);
  });
});

describe('inscription', () => {
  test('crée le compte, ouvre la session et ne montre jamais le hachage', async () => {
    const client = new Client();
    const res = await client.post('/api/auth/signup', account);
    expect(res.status).toBe(201);
    expect(res.headers.get('set-cookie')).toMatch(/HttpOnly/i);
    expect(res.headers.get('set-cookie')).toMatch(/SameSite=Lax/i);
    expect(JSON.stringify(res.body)).not.toContain('pbkdf2');
    const me = await client.get('/api/auth/me');
    expect(me.body).toEqual({
      user: { id: expect.any(String), email: 'papa@exemple.fr', name: 'Papa' },
      imageBaseUrl: '/img',
    });
  });

  test('refuse un e-mail déjà pris, même avec une autre casse', async () => {
    await new Client().post('/api/auth/signup', account);
    const res = await new Client().post('/api/auth/signup', { ...account, email: 'PAPA@exemple.fr' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('email_taken');
  });

  test('refuse un mot de passe de moins de 8 caractères', async () => {
    const res = await new Client().post('/api/auth/signup', { ...account, password: 'court12' });
    expect(res.status).toBe(400);
  });

  test("refuse un corps qui n'est pas du JSON", async () => {
    const res = await new Client().post('/api/auth/signup', new FormData());
    expect(res.status).toBe(400);
  });
});

describe('connexion', () => {
  test('ouvre une session avec le bon mot de passe', async () => {
    await signUp('Papa');
    const client = new Client();
    expect((await client.post('/api/auth/login', account)).status).toBe(200);
    expect((await client.get('/api/auth/me')).body.user.name).toBe('Papa');
  });

  test('répond la même chose pour un mauvais mot de passe et un e-mail inconnu', async () => {
    await signUp('Papa');
    const wrong = await new Client().post('/api/auth/login', { ...account, password: 'mauvais-mdp' });
    const unknown = await new Client().post('/api/auth/login', { ...account, email: 'x@exemple.fr' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('bad_credentials');
    expect(unknown).toMatchObject({ status: 401, body: wrong.body });
  });

  test('bloque après 10 échecs, même avec le bon mot de passe', async () => {
    await signUp('Papa');
    for (let i = 0; i < 10; i++) {
      await new Client().post('/api/auth/login', { ...account, password: 'mauvais-mdp' });
    }
    const res = await new Client().post('/api/auth/login', account);
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('too_many_attempts');
  });

  test("oublie les échecs de plus d'un quart d'heure", async () => {
    await signUp('Papa');
    const old = Date.now() - 16 * 60_000;
    await env.DB.batch(
      Array.from({ length: 10 }, () =>
        env.DB.prepare('INSERT INTO login_attempts (key, at) VALUES (?, ?)').bind('login:papa@exemple.fr', old),
      ),
    );
    expect((await new Client().post('/api/auth/login', account)).status).toBe(200);
  });
});

describe('session', () => {
  test("la déconnexion rend l'ancien cookie inutile", async () => {
    const client = await signUp('Papa');
    const stolen = new Client();
    stolen.cookie = client.cookie;
    await client.post('/api/auth/logout');
    expect((await stolen.get('/api/auth/me')).status).toBe(401);
  });

  test('une session expirée ne vaut plus rien', async () => {
    const client = await signUp('Papa');
    await env.DB.prepare('UPDATE sessions SET expires_at = ?').bind(Date.now() - 1).run();
    expect((await client.get('/api/auth/me')).status).toBe(401);
  });

  test('le jeton de session n’est pas stocké en clair', async () => {
    const client = await signUp('Papa');
    const row = await env.DB.prepare('SELECT token_hash FROM sessions').first<{ token_hash: string }>();
    expect(client.cookie).not.toContain(row!.token_hash);
  });
});

describe('inscriptions libres', () => {
  test('un site en ligne accepte une inscription sans code', async () => {
    const online = new Client('https://album.exemple.fr');
    expect((await online.post('/api/auth/signup', account)).status).toBe(201);
  });

  test('dix comptes créés de suite depuis la même connexion bloquent le suivant', async () => {
    const send = (n: number) =>
      new Client().post('/api/auth/signup', { ...account, email: `compte${n}@exemple.fr` });
    for (let n = 0; n < 10; n++) expect((await send(n)).status).toBe(201);
    expect((await send(10)).status).toBe(429);
  });
});
