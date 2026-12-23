import { describe, expect, test } from 'vitest';
import { ApiError } from '../../src/api.ts';
import { type QueueDeps, UploadQueue } from '../../src/upload/queue.ts';

const photo = (name: string, content = name) => new File([content], name, { type: 'image/jpeg' });
const photos = (count: number) => Array.from({ length: count }, (_, i) => photo(`${i}.jpg`));
const networkDown = () => new ApiError(0, 'network', 'Connexion perdue');

/** Une file dont le « serveur » est une simple liste de ce qui a été reçu. */
function setup(overrides: Partial<QueueDeps<string>> = {}) {
  const sent: string[] = [];
  const queue = new UploadQueue<string>({
    knownHashes: async () => [],
    hash: (file) => file.text(),
    prepare: async (file) => file.name,
    send: async (prepared) => {
      sent.push(prepared);
    },
    wait: async () => {},
    ...overrides,
  });
  return { queue, sent };
}

describe('UploadQueue', () => {
  test('envoie tout, au plus trois à la fois, et prépare une image à la fois', async () => {
    const peak = { sending: 0, preparing: 0 };
    const now = { sending: 0, preparing: 0 };
    const track = async (kind: 'sending' | 'preparing') => {
      peak[kind] = Math.max(peak[kind], ++now[kind]);
      await new Promise((resolve) => setTimeout(resolve, 2));
      now[kind]--;
    };
    const { queue } = setup({
      prepare: async (file) => {
        await track('preparing');
        return file.name;
      },
      send: () => track('sending'),
    });
    await queue.add(photos(12));
    expect(queue.state).toMatchObject({ total: 12, done: 12, skipped: 0, failed: [], active: false });
    expect(peak.preparing).toBe(1);
    expect(peak.sending).toBeGreaterThan(0);
    expect(peak.sending).toBeLessThanOrEqual(3);
  });

  test('après une coupure, resélectionner tout n’envoie que ce qui manque', async () => {
    const { queue, sent } = setup({ knownHashes: async () => ['0.jpg', '1.jpg'] });
    await queue.add(photos(4));
    expect(sent.sort()).toEqual(['2.jpg', '3.jpg']);
    expect(queue.state).toMatchObject({ total: 4, done: 2, skipped: 2 });
  });

  test('une photo supprimée du site puis resélectionnée repart', async () => {
    const online = new Set<string>();
    const { queue, sent } = setup({ knownHashes: async () => [...online] });
    await queue.add(photos(1));
    online.clear();
    await queue.add(photos(1));
    expect(sent).toEqual(['0.jpg', '0.jpg']);
    expect(queue.state).toMatchObject({ done: 2, skipped: 0 });
  });

  test('le même contenu sous deux noms ne part qu’une fois', async () => {
    const { queue, sent } = setup();
    await queue.add([photo('a.jpg', 'pareil'), photo('a (1).jpg', 'pareil')]);
    expect(sent).toHaveLength(1);
    expect(queue.state).toMatchObject({ done: 1, skipped: 1 });
  });

  test('réessaie quand le réseau coupe, puis réussit', async () => {
    let calls = 0;
    const waits: number[] = [];
    const { queue } = setup({
      send: async () => {
        if (++calls < 3) throw networkDown();
      },
      wait: async (ms) => {
        waits.push(ms);
      },
    });
    await queue.add(photos(1));
    expect(queue.state).toMatchObject({ done: 1, failed: [] });
    expect(waits).toHaveLength(2);
    expect(waits[1]).toBeGreaterThan(waits[0]!);
  });

  test("un échec n'arrête pas les autres et peut être relancé", async () => {
    let down = true;
    const { queue } = setup({
      send: async (name) => {
        if (down && name === '1.jpg') throw networkDown();
      },
    });
    await queue.add(photos(3));
    expect(queue.state).toMatchObject({ done: 2, failed: [{ name: '1.jpg', reason: 'Connexion perdue' }] });
    down = false;
    await queue.retryFailed();
    expect(queue.state).toMatchObject({ total: 3, done: 3, failed: [], active: false });
  });

  test("n'insiste pas quand le serveur refuse la photo", async () => {
    let calls = 0;
    const { queue } = setup({
      send: async () => {
        calls++;
        throw new ApiError(400, 'not_jpeg', 'Refusée');
      },
    });
    await queue.add(photos(1));
    expect(calls).toBe(1);
    expect(queue.state.failed).toEqual([{ name: '0.jpg', reason: 'Refusée' }]);
  });

  test('une image illisible est signalée en français', async () => {
    const { queue } = setup({
      prepare: async () => {
        throw new DOMException('The source image could not be decoded.');
      },
    });
    await queue.add(photos(1));
    expect(queue.state.failed).toEqual([{ name: '0.jpg', reason: "Cette image n'a pas pu être lue." }]);
  });

  test('laisse de côté vidéos et documents, et le dit', async () => {
    const { queue, sent } = setup();
    await queue.add([photo('a.jpg'), new File([''], 'film.mov', { type: 'video/quicktime' })]);
    expect(sent).toEqual(['a.jpg']);
    expect(queue.state).toMatchObject({ total: 1, ignored: 1 });
  });

  test('envoie quand même si la liste des photos connues est injoignable', async () => {
    const { queue, sent } = setup({
      knownHashes: async () => {
        throw networkDown();
      },
    });
    await queue.add(photos(2));
    expect(sent).toHaveLength(2);
  });

  test("un ajout fait juste quand l'envoi se termine n'est pas oublié", async () => {
    const { queue, sent } = setup();
    let late: Promise<void> | undefined;
    let asked = false;
    queue.subscribe(() => {
      if (asked || queue.state.active || queue.state.done !== 1) return;
      asked = true;
      late = queue.add([photo('tardive.jpg')]);
    });
    await queue.add([photo('a.jpg')]);
    await late;
    expect(sent).toEqual(['a.jpg', 'tardive.jpg']);
    expect(queue.state).toMatchObject({ total: 2, done: 2, active: false });
  });

  test('clear oublie un envoi terminé, jamais un envoi en cours', async () => {
    const { queue } = setup();
    const running = queue.add(photos(2));
    queue.clear();
    expect(queue.state.total).toBe(2);
    await running;
    queue.clear();
    expect(queue.state).toEqual({ total: 0, done: 0, skipped: 0, ignored: 0, failed: [], active: false });
  });

  test('après clear, les photos en échec ne sont pas relancées', async () => {
    const { queue } = setup({
      send: async () => {
        throw new ApiError(400, 'not_jpeg', 'Refusée');
      },
    });
    await queue.add(photos(1));
    queue.clear();
    await queue.retryFailed();
    expect(queue.state).toMatchObject({ total: 0, failed: [] });
  });

  test('on peut ajouter des photos pendant un envoi', async () => {
    const { queue } = setup();
    await Promise.all([queue.add(photos(2)), queue.add([photo('plus.jpg')])]);
    expect(queue.state).toMatchObject({ total: 3, done: 3, active: false });
  });
});
