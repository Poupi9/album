import { ApiError } from '../api.ts';
import { isPhoto } from './image.ts';

const PARALLEL_SENDS = 3;
const RETRY_WAITS_MS = [1000, 4000];

export interface QueueDeps<Prepared> {
  /** Empreintes des photos déjà en ligne. */
  knownHashes(): Promise<string[]>;
  hash(file: File): Promise<string>;
  prepare(file: File, hash: string): Promise<Prepared>;
  send(prepared: Prepared): Promise<void>;
  wait(ms: number): Promise<void>;
}

export interface QueueState {
  total: number;
  done: number;
  /** Déjà en ligne : rien à renvoyer. */
  skipped: number;
  /** Vidéos et documents laissés de côté. */
  ignored: number;
  failed: { name: string; reason: string }[];
  active: boolean;
}

export const EMPTY_QUEUE: QueueState = {
  total: 0,
  done: 0,
  skipped: 0,
  ignored: 0,
  failed: [],
  active: false,
};

const reasonFor = (error: unknown) =>
  error instanceof ApiError ? error.message : "Cette image n'a pas pu être lue.";

export class UploadQueue<Prepared> {
  state: QueueState = EMPTY_QUEUE;

  #pending: File[] = [];
  #failedFiles: File[] = [];
  #seen = new Set<string>();
  #listeners = new Set<() => void>();
  #running: Promise<void> | null = null;
  #lastPreparation: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: QueueDeps<Prepared>) {}

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Se termine quand toute la file est traitée. */
  add(files: File[]): Promise<void> {
    const accepted = files.filter(isPhoto);
    this.#update({
      total: this.state.total + accepted.length,
      ignored: this.state.ignored + files.length - accepted.length,
    });
    this.#pending.push(...accepted);
    return this.#run();
  }

  retryFailed(): Promise<void> {
    this.#pending.push(...this.#failedFiles);
    this.#failedFiles = [];
    this.#update({ failed: [] });
    return this.#run();
  }

  /** Oublie le bilan d'un envoi terminé. Sans effet pendant un envoi. */
  clear(): void {
    if (this.#running) return;
    this.#failedFiles = [];
    this.#update(EMPTY_QUEUE);
  }

  #update(change: Partial<QueueState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.#listeners) listener();
  }

  #run(): Promise<void> {
    this.#running ??= this.#process().finally(() => {
      this.#running = null;
      // Des photos ajoutées pendant la toute dernière étape.
      if (this.#pending.length > 0) return this.#run();
    });
    return this.#running;
  }

  async #process(): Promise<void> {
    if (this.#pending.length === 0) return;
    this.#update({ active: true });
    // Sans cette liste on renverrait des photos pour rien, mais le serveur
    // reconnaît lui aussi les doublons : ce n'est pas une raison de s'arrêter.
    const known = await this.deps.knownHashes().catch(() => null);
    // On repart de la liste du serveur : une photo supprimée depuis peut revenir.
    if (known) this.#seen = new Set(known);
    while (this.#pending.length > 0) {
      await Promise.all(Array.from({ length: PARALLEL_SENDS }, () => this.#work()));
    }
    this.#update({ active: false });
  }

  async #work(): Promise<void> {
    for (let file = this.#pending.shift(); file; file = this.#pending.shift()) {
      await this.#handle(file);
    }
  }

  async #handle(file: File): Promise<void> {
    let hash: string | undefined;
    try {
      hash = await this.deps.hash(file);
      if (this.#seen.has(hash)) {
        this.#update({ skipped: this.state.skipped + 1 });
        return;
      }
      this.#seen.add(hash);
      const prepared = await this.#prepareInTurn(file, hash);
      await this.#sendWithRetries(prepared);
      this.#update({ done: this.state.done + 1 });
    } catch (error) {
      if (hash) this.#seen.delete(hash);
      this.#failedFiles.push(file);
      this.#update({ failed: [...this.state.failed, { name: file.name, reason: reasonFor(error) }] });
    }
  }

  /** Une à la fois : décoder trois grandes photos ensemble fait planter Safari iOS. */
  #prepareInTurn(file: File, hash: string): Promise<Prepared> {
    const turn = this.#lastPreparation.then(() => this.deps.prepare(file, hash));
    this.#lastPreparation = turn.catch(() => {});
    return turn;
  }

  async #sendWithRetries(prepared: Prepared): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.deps.send(prepared);
      } catch (error) {
        const pause = RETRY_WAITS_MS[attempt];
        if (pause === undefined || !(error instanceof ApiError) || !error.retryable) throw error;
        await this.deps.wait(pause);
      }
    }
  }
}
