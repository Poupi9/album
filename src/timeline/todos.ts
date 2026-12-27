import { count } from '../format.ts';

export type TodoKind = 'unplaced' | 'uncertain' | 'duplicates';

const TEXT: Record<TodoKind, (howMany: number) => string> = {
  unplaced: (n) => `${count(n, "photo n'a", "photos n'ont")} pas de date`,
  uncertain: (n) => `${count(n, 'photo a une date', 'photos ont une date')} à vérifier`,
  duplicates: (n) => count(n, 'photo est en double', 'photos sont en double'),
};

/** Ce qui reste à ranger dans l'album, dans l'ordre où le faire. */
export const todosOf = (howMany: Record<TodoKind, number>): { kind: TodoKind; text: string }[] =>
  (['unplaced', 'uncertain', 'duplicates'] as const)
    .filter((kind) => howMany[kind] > 0)
    .map((kind) => ({ kind, text: TEXT[kind](howMany[kind]) }));
