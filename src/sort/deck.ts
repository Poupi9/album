import type { Photo } from '../../shared/types.ts';

/** La pile des photos à trier. L'avis lui-même est envoyé par la page. */
export class Deck {
  #pile: Photo[];
  #history: Photo[] = [];
  #total: number;

  constructor(photos: Photo[]) {
    this.#pile = photos.filter((photo) => photo.myVote === null);
    this.#total = photos.length;
  }

  get current(): Photo | null {
    return this.#pile[0] ?? null;
  }

  /** Les photos qui suivent celle en cours. */
  next(count: number): Photo[] {
    return this.#pile.slice(1, count + 1);
  }

  get progress(): { seen: number; total: number } {
    return { seen: this.#total - this.#pile.length, total: this.#total };
  }

  get canUndo(): boolean {
    return this.#history.length > 0;
  }

  /** Retire la photo en cours de la pile et la renvoie. */
  choose(): Photo | null {
    const photo = this.#pile.shift();
    if (!photo) return null;
    this.#history.push(photo);
    return photo;
  }

  undo(): Photo | null {
    const photo = this.#history.pop();
    if (!photo) return null;
    this.#pile.unshift(photo);
    return photo;
  }

  /** Le choix n'a pas pu être enregistré : la photo revient, sans prendre la place de celle regardée. */
  putBack(photoId: string): void {
    const index = this.#history.findIndex((photo) => photo.id === photoId);
    if (index === -1) return;
    const [photo] = this.#history.splice(index, 1);
    this.#pile.splice(1, 0, photo!);
  }

  /** Prend en compte les photos ajoutées ou supprimées par les autres. */
  sync(photos: Photo[]): void {
    const alive = new Set(photos.map((photo) => photo.id));
    this.#history = this.#history.filter((photo) => alive.has(photo.id));
    this.#pile = this.#pile.filter((photo) => alive.has(photo.id));
    const known = new Set([...this.#history, ...this.#pile].map((photo) => photo.id));
    this.#pile.push(...photos.filter((photo) => photo.myVote === null && !known.has(photo.id)));
    this.#total = photos.length;
  }
}
