import { type PreparedImage, prepareImage } from './image.ts';
import type { WorkerAnswer } from './image.worker.ts';

let worker: Worker | null = null;

/**
 * Prépare l'image hors du fil principal. La page reste fluide, et surtout
 * l'envoi garde sa vitesse quand on change d'onglet : les navigateurs brident
 * l'encodage d'images des onglets en arrière-plan à une image par seconde.
 * À appeler pour une seule photo à la fois.
 */
export function prepareInThread(file: File): Promise<PreparedImage> {
  if (typeof OffscreenCanvas === 'undefined') return prepareImage(file);
  worker ??= new Worker(new URL('./image.worker.ts', import.meta.url), { type: 'module' });
  const current = worker;
  return new Promise((resolve, reject) => {
    current.onmessage = ({ data }: MessageEvent<WorkerAnswer>) =>
      'image' in data ? resolve(data.image) : reject(new Error(data.error));
    current.onerror = () => {
      // Mémoire épuisée, par exemple : on repart d'un Worker neuf à la photo suivante.
      current.terminate();
      worker = null;
      reject(new Error('Le traitement de la photo s’est arrêté.'));
    };
    current.postMessage(file);
  });
}
