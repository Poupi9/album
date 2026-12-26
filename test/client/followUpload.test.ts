import { expect, test } from 'vitest';
import { followUpload } from '../../src/upload/followUpload.ts';
import { UploadQueue } from '../../src/upload/queue.ts';

function setup(sendMs = 0) {
  let now = 1_000_000;
  const calls: string[] = [];
  const queue = new UploadQueue<File>({
    knownHashes: async () => ['connue.jpg'],
    hash: async (file) => file.name,
    prepare: async (file) => file,
    send: async () => void (now += sendMs),
    wait: async () => {},
  });
  followUpload(
    queue,
    {
      active: (active) => calls.push(active ? 'début' : 'fin'),
      refresh: () => calls.push('rafraîchir'),
      finished: () => calls.push('terminé'),
    },
    () => now,
  );
  return { queue, calls };
}
const files = (...names: string[]) => names.map((name) => new File(['x'], name));

test("une seule photo envoyée déclenche bien l'étape finale", async () => {
  const { queue, calls } = setup();
  await queue.add(files('a.jpg'));
  expect(calls.filter((call) => call === 'terminé')).toHaveLength(1);
});

test("l'étape finale a lieu même si la dernière photo vient de rafraîchir la liste", async () => {
  const { queue, calls } = setup(120_000);
  await queue.add(files('a.jpg', 'b.jpg', 'c.jpg'));
  expect(calls.at(-1)).toBe('terminé');
});

test('un envoi qui n’ajoute rien ne déclenche pas l’étape finale', async () => {
  const { queue, calls } = setup();
  await queue.add(files('connue.jpg'));
  expect(calls).toEqual(['début', 'fin']);
});

test("un deuxième envoi, après effacement du bilan ou non, a aussi son étape finale", async () => {
  const { queue, calls } = setup();
  await queue.add(files('a.jpg'));
  await queue.add(files('b.jpg'));
  queue.clear();
  await queue.add(files('c.jpg'));
  expect(calls.filter((call) => call === 'terminé')).toHaveLength(3);
});

test('la liste est rafraîchie au plus une fois par minute', async () => {
  const { queue, calls } = setup(1000);
  await queue.add(files('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'));
  expect(calls.filter((call) => call === 'rafraîchir')).toHaveLength(1);
});
