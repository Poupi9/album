import { afterEach, expect, test, vi } from 'vitest';
import { api, ApiError } from '../../src/api.ts';

const answer = (response: () => Promise<Response>) => vi.stubGlobal('fetch', vi.fn(response));
const failure = (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error as ApiError);

afterEach(() => vi.unstubAllGlobals());

test('rend le corps JSON', async () => {
  answer(async () => Response.json({ albums: [] }));
  expect(await api.get('/albums')).toEqual({ albums: [] });
});

test('garde le code et le message du serveur', async () => {
  answer(async () => Response.json({ error: { code: 'email_taken', message: 'Déjà pris' } }, { status: 409 }));
  const error = await failure(api.post('/auth/signup', {}));
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ status: 409, code: 'email_taken', message: 'Déjà pris' });
});

test('réseau coupé : une erreur claire, que l’on peut réessayer', async () => {
  answer(async () => {
    throw new TypeError('Failed to fetch');
  });
  const error = await failure(api.get('/albums'));
  expect(error).toMatchObject({ status: 0, code: 'network', retryable: true });
  expect(error!.message).toMatch(/connexion/i);
});

test("une page d'erreur qui n'est pas du JSON donne un message en français", async () => {
  answer(async () => new Response('<h1>502</h1>', { status: 502 }));
  const error = await failure(api.get('/albums'));
  expect(error).toMatchObject({ status: 502, code: 'unknown', retryable: true });
  expect(error!.message).toMatch(/réessaie/i);
});

test('un refus ne se réessaie pas, sauf « trop de demandes »', () => {
  expect(new ApiError(400, 'invalid', '').retryable).toBe(false);
  expect(new ApiError(429, 'x', '').retryable).toBe(true);
});
