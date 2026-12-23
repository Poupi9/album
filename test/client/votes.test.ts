import { describe, expect, test } from 'vitest';
import type { Photo, Vote } from '../../shared/types.ts';
import { VoteOutbox } from '../../src/votes.ts';

const photo = (id: string, extra: Partial<Photo> = {}) =>
  ({ id, likes: 0, dislikes: 0, myVote: null, ...extra }) as Photo;

/** Un serveur dont chaque réponse attend qu'on la libère. */
function setup() {
  const waiting: { photoId: string; value: Vote | null; ok: () => void; ko: () => void }[] = [];
  const lost: [string, Vote | null][] = [];
  const outbox = new VoteOutbox(
    (photoId, value) =>
      new Promise<void>((resolve, reject) => {
        waiting.push({ photoId, value, ok: resolve, ko: () => reject(new Error('coupure')) });
      }),
    (photoId, before) => lost.push([photoId, before]),
  );
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return { outbox, waiting, lost, settle };
}

describe('VoteOutbox', () => {
  test('les votes sur des photos différentes partent sans s’attendre', () => {
    const { outbox, waiting } = setup();
    for (const id of ['a', 'b', 'c']) outbox.set(id, 1, null);
    expect(waiting.map(({ photoId }) => photoId)).toEqual(['a', 'b', 'c']);
    expect(outbox.pending).toBe(3);
  });

  test('sur une même photo, le dernier choix part après le premier', async () => {
    const { outbox, waiting, settle } = setup();
    outbox.set('a', 1, null);
    outbox.set('a', 0, 1);
    outbox.set('a', -1, 0);
    expect(waiting).toHaveLength(1);
    waiting[0]!.ok();
    await settle();
    expect(waiting.map(({ value }) => value)).toEqual([1, -1]);
    waiting[1]!.ok();
    await settle();
    expect(outbox.pending).toBe(0);
  });

  test('le premier choix échoue, le suivant part quand même', async () => {
    const { outbox, waiting, lost, settle } = setup();
    outbox.set('a', 1, null);
    outbox.set('a', -1, 1);
    waiting[0]!.ko();
    await settle();
    expect(waiting[1]!.value).toBe(-1);
    waiting[1]!.ok();
    await settle();
    expect(lost).toEqual([]);
    expect(outbox.pending).toBe(0);
  });

  test('un échec rend le dernier avis connu du serveur', async () => {
    const { outbox, waiting, lost, settle } = setup();
    outbox.set('a', 1, null);
    outbox.set('a', -1, 1);
    waiting[0]!.ok();
    await settle();
    waiting[1]!.ko();
    await settle();
    expect(lost).toEqual([['a', 1]]);
    expect(outbox.pending).toBe(0);
  });

  test('une liste relue pendant l’envoi garde les choix en attente', () => {
    const { outbox } = setup();
    const since = outbox.now;
    outbox.set('a', 1, null);
    outbox.set('b', -1, null);
    expect(outbox.apply([photo('a'), photo('b'), photo('c')], since)).toEqual([
      photo('a', { likes: 1, myVote: 1 }),
      photo('b', { dislikes: 1, myVote: -1 }),
      photo('c'),
    ]);
  });

  test('un vote confirmé pendant la lecture compte, un vote confirmé avant laisse parler le serveur', async () => {
    const { outbox, waiting, settle } = setup();
    const since = outbox.now;
    outbox.set('a', 1, null);
    waiting[0]!.ok();
    await settle();
    expect(outbox.apply([photo('a')], since)[0]!.myVote).toBe(1);
    // Depuis un autre appareil, la même personne a changé d'avis entre-temps.
    const fresh = [photo('a', { dislikes: 1, myVote: -1 })];
    expect(outbox.apply(fresh, outbox.now)).toEqual(fresh);
  });

  test('prévient quand il reste des choix à enregistrer', async () => {
    const { outbox, waiting, settle } = setup();
    const seen: number[] = [];
    outbox.subscribe(() => seen.push(outbox.pending));
    outbox.set('a', 1, null);
    waiting[0]!.ok();
    await settle();
    expect(seen).toEqual([1, 0]);
  });
});
