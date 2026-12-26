import type { PhotoMeta } from '../../shared/types.ts';
import { api } from '../api.ts';
import { arrangePhotos } from '../arrangePhotos.ts';
import { refreshAlbum, refreshPhotos } from '../data.ts';
import { guardLeaving } from '../leaveGuard.ts';
import { removeDuplicates } from '../removeDuplicates.ts';
import { readExif } from './exif.ts';
import { resolveDate } from './fileDate.ts';
import { followUpload } from './followUpload.ts';
import { prepareInThread } from './imageThread.ts';
import { UploadQueue } from './queue.ts';

async function sha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function prepare(file: File, contentHash: string): Promise<FormData> {
  const exif = await readExif(await file.arrayBuffer());
  const date = resolveDate({
    exif: exif.takenAt,
    fileName: file.name,
    lastModified: file.lastModified,
  });
  const image = await prepareInThread(file);
  const meta: PhotoMeta = {
    fileName: file.name,
    contentHash,
    phash: image.phash,
    takenAt: date.takenAt,
    takenAtSource: date.source,
    lat: exif.lat,
    lng: exif.lng,
    width: image.width,
    height: image.height,
  };
  const form = new FormData();
  form.set('meta', JSON.stringify(meta));
  form.set('album', image.album, 'album.jpg');
  form.set('thumb', image.thumb, 'thumb.jpg');
  return form;
}

/** Un téléphone qui se met en veille couperait l'envoi. */
function keepAwake(): () => void {
  const lock = navigator.wakeLock?.request('screen').catch(() => null);
  return () => void lock?.then((sentinel) => sentinel?.release());
}

function createQueue(albumId: string): UploadQueue<FormData> {
  const queue = new UploadQueue<FormData>({
    knownHashes: async () =>
      (await api.get<{ hashes: string[] }>(`/albums/${albumId}/photos/hashes`)).hashes,
    hash: sha256,
    prepare,
    send: async (form) => {
      await api.post(`/albums/${albumId}/photos`, form);
    },
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });

  let sleep: (() => void) | undefined;
  followUpload(queue, {
    active: (active) => {
      if (active) sleep = keepAwake();
      else sleep?.();
      guardLeaving(`envoi-${albumId}`, active);
    },
    refresh: () => void refreshPhotos(albumId),
    finished: () =>
      void refreshAlbum(albumId)
        .then(() => removeDuplicates(albumId))
        .then(() => arrangePhotos(albumId)),
  });
  return queue;
}

const queues = new Map<string, UploadQueue<FormData>>();

/** La file survit au changement d'onglet dans l'album : l'envoi continue. */
export function uploadQueue(albumId: string): UploadQueue<FormData> {
  let queue = queues.get(albumId);
  if (!queue) queues.set(albumId, (queue = createQueue(albumId)));
  return queue;
}
