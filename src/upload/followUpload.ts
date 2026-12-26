import type { UploadQueue } from './queue.ts';

/**
 * Chaque rafraîchissement relit toutes les photos de l'album, et l'offre
 * gratuite de la base limite les lectures par jour : on les espace.
 */
const REFRESH_EVERY_MS = 60_000;

interface Steps {
  active(active: boolean): void;
  /** Des photos sont arrivées, l'envoi continue. */
  refresh(): void;
  /** L'envoi est terminé et a ajouté au moins une photo. */
  finished(): void;
}

export function followUpload(
  queue: UploadQueue<unknown>,
  steps: Steps,
  now: () => number = Date.now,
): void {
  let wasActive = false;
  let doneBefore = 0;
  let shown = 0;
  let lastRefresh = 0;
  queue.subscribe(() => {
    const { active, done } = queue.state;
    if (active !== wasActive) {
      wasActive = active;
      steps.active(active);
      if (active) {
        doneBefore = shown = done;
      } else if (done > doneBefore) {
        // Même si la dernière photo vient de rafraîchir la liste : c'est ici
        // que les doublons partent et que les photos sans date sont rangées.
        lastRefresh = now();
        steps.finished();
      }
    } else if (active && done > shown && now() - lastRefresh > REFRESH_EVERY_MS) {
      lastRefresh = now();
      shown = done;
      steps.refresh();
    }
  });
}
