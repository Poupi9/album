import { env, exports } from 'cloudflare:workers';
import { expect, test } from 'vitest';

const get = (path: string) => exports.default.fetch(new Request(`http://album.test${path}`));

test('le service répond', async () => {
  const res = await get('/api/health');
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

test("une adresse d'API inconnue donne une erreur JSON", async () => {
  const res = await get('/api/inconnu');
  expect(res.status).toBe(404);
  expect(await res.json()).toMatchObject({ error: { code: 'not_found' } });
});

test('la base refuse un vote hors de -1, 0, +1', async () => {
  const vote = env.DB.prepare(
    "INSERT INTO votes (photo_id, user_id, value, updated_at) VALUES ('p', 'u', 2, 0)",
  );
  await expect(vote.run()).rejects.toThrow(/CHECK/);
});
