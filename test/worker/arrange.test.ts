import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { addPhoto, Client, listPhotos, signUp, trip } from './helpers.ts';

const at = (day: number) => Date.UTC(2024, 7, day, 12);
const realAi = env.AI;
const run = vi.fn();

beforeEach(() => {
  run.mockReset().mockImplementation(async (_model: string, { messages }: { messages: unknown[] }) => ({
    data: messages.map(() => ({ embedding: [1, 0, -1] })),
  }));
  env.AI = { run } as unknown as Ai;
});
afterEach(() => {
  env.AI = realAi;
});

async function setup() {
  const group = await trip();
  const url = `/api/albums/${group.album.id}/photos`;
  const lost = await addPhoto(group.papa, group.album.id, { takenAt: at(24), takenAtSource: 'file' });
  const dated = await addPhoto(group.papa, group.album.id, { takenAt: at(2) });
  const find = async (id: string) =>
    (await listPhotos(group.papa, group.album.id)).find((photo) => photo.id === id)!;
  return { ...group, url, lost, dated, find };
}

test("l'IA ne lit chaque photo qu'une fois", async () => {
  const { papa, url, lost, dated } = await setup();
  const first = await papa.post(`${url}/vectors`, { ids: [lost, dated] });
  expect(first.status).toBe(200);
  expect(first.body.vectors.map((row: { id: string }) => row.id).sort()).toEqual([lost, dated].sort());
  await papa.post(`${url}/vectors`, { ids: [lost, dated] });
  expect(run).toHaveBeenCalledTimes(1);
  expect((await papa.get(`${url}/vectors`)).body.vectors).toHaveLength(2);
});

test("les photos d'un autre album ne sont pas lues", async () => {
  const { url, lost } = await setup();
  const voisin: Client = await signUp('Voisin');
  expect((await voisin.post(`${url}/vectors`, { ids: [lost] })).status).toBe(404);
  const own = await voisin.post('/api/albums', { title: 'A', theme: 'mer', password: 'marmotte' });
  const res = await voisin.post(`/api/albums/${own.body.album.id}/photos/vectors`, { ids: [lost] });
  expect(res.body.vectors).toEqual([]);
  expect(run).not.toHaveBeenCalled();
});

test("une panne de l'IA donne un message clair", async () => {
  const { papa, url, lost } = await setup();
  run.mockRejectedValue(new Error('quota'));
  const res = await papa.post(`${url}/vectors`, { ids: [lost] });
  expect(res.status).toBe(503);
  expect(res.body.error.code).toBe('ai_unavailable');
});

test('range les photos sans date, jamais les autres, et sait tout annuler', async () => {
  const { papa, lea, url, lost, dated, find } = await setup();
  const placements = [lost, dated].map((id) => ({ id, sortAt: at(5) }));
  expect((await lea.post(`${url}/arrange`, { placements })).body).toEqual({ placed: 1 });
  expect(await find(lost)).toMatchObject({ sortAt: at(5), takenAt: at(24), aiPlaced: 1 });
  expect(await find(dated)).toMatchObject({ sortAt: at(2), aiPlaced: 0 });
  await papa.del(`${url}/arrange`);
  expect(await find(lost)).toMatchObject({ sortAt: at(24), aiPlaced: 0 });
});

test("une photo corrigée à la main n'est plus au nom de l'IA et résiste à l'annulation", async () => {
  const { papa, url, lost, find } = await setup();
  await papa.post(`${url}/arrange`, { placements: [{ id: lost, sortAt: at(5) }] });
  await papa.post(`/api/photos/${lost}/move`, { at: at(6) });
  await papa.del(`${url}/arrange`);
  expect(await find(lost)).toMatchObject({ sortAt: at(6), takenAtSource: 'manual', aiPlaced: 0 });
});
