import { type PreparedImage, prepareImage } from './image.ts';

export type WorkerAnswer = { image: PreparedImage } | { error: string };

addEventListener('message', async (event: MessageEvent<File>) => {
  let answer: WorkerAnswer;
  try {
    answer = { image: await prepareImage(event.data) };
  } catch (error) {
    answer = { error: String(error) };
  }
  postMessage(answer);
});
