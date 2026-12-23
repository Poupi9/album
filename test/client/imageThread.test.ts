import { afterEach, beforeEach, expect, test, vi } from 'vitest';

/** Répond après un délai, comme un vrai Worker qui traite une image. */
class SlowWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminate() {}
  postMessage(file: File) {
    const delay = file.name.startsWith('lente') ? 30 : 5;
    setTimeout(() => {
      if (file.name.includes('crash')) this.onerror?.();
      else this.onmessage?.({ data: { image: { from: file.name } } });
    }, delay);
  }
}

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('Worker', SlowWorker);
});
afterEach(() => vi.unstubAllGlobals());

const file = (name: string) => new File(['x'], name);

test('deux albums envoyés en même temps reçoivent chacun leur image', async () => {
  const { prepareInThread } = await import('../../src/upload/imageThread.ts');
  const answers = await Promise.all([
    prepareInThread(file('lente-dolomites.jpg')),
    prepareInThread(file('corse.jpg')),
  ]);
  expect(answers).toEqual([{ from: 'lente-dolomites.jpg' }, { from: 'corse.jpg' }]);
}, 1000);

test('une photo qui fait planter le traitement ne bloque pas la suivante', async () => {
  const { prepareInThread } = await import('../../src/upload/imageThread.ts');
  const broken = prepareInThread(file('crash.jpg'));
  const next = prepareInThread(file('ok.jpg'));
  await expect(broken).rejects.toThrow();
  expect(await next).toEqual({ from: 'ok.jpg' });
}, 1000);
