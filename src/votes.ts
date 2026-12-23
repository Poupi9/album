import type { Photo, Vote } from '../shared/types.ts';
import { applyVote } from './photoCache.ts';

type Opinion = Vote | null;

interface Entry {
  /** Le dernier choix fait à l'écran. */
  value: Opinion;
  /** Le dernier avis connu du serveur, à remettre si l'envoi échoue. */
  saved: Opinion;
  sending: boolean;
  savedAt: number;
}

/**
 * Les votes en route vers le serveur. Une photo n'attend pas les autres ; sur
 * une même photo, les choix partent dans l'ordre et seul le dernier compte.
 */
export class VoteOutbox {
  pending = 0;
  #entries = new Map<string, Entry>();
  #clock = 0;
  #listeners = new Set<() => void>();

  constructor(
    private readonly send: (photoId: string, value: Opinion) => Promise<unknown>,
    private readonly onLost: (photoId: string, saved: Opinion, error: unknown) => void,
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Repère à prendre avant de lire la liste, pour `apply`. */
  get now(): number {
    return this.#clock;
  }

  set(photoId: string, value: Opinion, shown: Opinion): void {
    const current = this.#entries.get(photoId);
    if (current?.sending) {
      current.value = value;
      return;
    }
    const entry: Entry = { value, saved: shown, sending: true, savedAt: 0 };
    this.#entries.set(photoId, entry);
    this.#count(1);
    void this.#deliver(photoId, entry);
  }

  /**
   * Remet mes choix par-dessus une liste lue sur le serveur : ceux qui sont en
   * route, et ceux arrivés pendant la lecture, que la liste peut ignorer.
   */
  apply(photos: Photo[], since: number): Photo[] {
    return photos.map((photo) => {
      const entry = this.#entries.get(photo.id);
      if (!entry || (!entry.sending && entry.savedAt <= since)) return photo;
      return applyVote([photo], photo.id, entry.value)[0]!;
    });
  }

  async #deliver(photoId: string, entry: Entry): Promise<void> {
    let sent: Opinion;
    do {
      sent = entry.value;
      try {
        await this.send(photoId, sent);
        entry.saved = sent;
      } catch (error) {
        // Un choix plus récent attend : c'est lui qu'il faut enregistrer.
        if (entry.value !== sent) continue;
        this.#entries.delete(photoId);
        this.#count(-1);
        this.onLost(photoId, entry.saved, error);
        return;
      }
    } while (entry.value !== sent);
    entry.sending = false;
    entry.savedAt = ++this.#clock;
    this.#count(-1);
  }

  #count(difference: 1 | -1): void {
    this.pending += difference;
    for (const listener of this.#listeners) listener();
  }
}
