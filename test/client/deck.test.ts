import { describe, expect, test } from 'vitest';
import type { Photo, Vote } from '../../shared/types.ts';
import { Deck } from '../../src/sort/deck.ts';

const photo = (id: string, myVote: Vote | null = null) => ({ id, myVote }) as Photo;
const ids = (photos: Photo[]) => photos.map(({ id }) => id);

describe('Deck', () => {
  test('ne garde que les photos jamais vues, dans l’ordre du voyage', () => {
    const deck = new Deck([photo('a', 1), photo('b'), photo('c', 0), photo('d'), photo('e')]);
    expect(deck.current?.id).toBe('b');
    expect(ids(deck.next(2))).toEqual(['d', 'e']);
    expect(deck.progress).toEqual({ seen: 2, total: 5 });
  });

  test('choisir avance et rend la photo choisie', () => {
    const deck = new Deck([photo('a'), photo('b')]);
    expect(deck.choose()?.id).toBe('a');
    expect(deck.current?.id).toBe('b');
    expect(deck.progress).toEqual({ seen: 1, total: 2 });
    deck.choose();
    expect(deck.current).toBeNull();
    expect(deck.choose()).toBeNull();
    expect(deck.progress).toEqual({ seen: 2, total: 2 });
  });

  test('annuler ramène les photos une par une, en remontant', () => {
    const deck = new Deck([photo('a'), photo('b'), photo('c')]);
    deck.choose();
    deck.choose();
    expect(deck.undo()?.id).toBe('b');
    expect(deck.undo()?.id).toBe('a');
    expect(deck.current?.id).toBe('a');
    expect(ids(deck.next(5))).toEqual(['b', 'c']);
    expect(deck.progress.seen).toBe(0);
    expect(deck.undo()).toBeNull();
  });

  test('on n’annule que ses choix de cette séance', () => {
    expect(new Deck([photo('a', 1), photo('b')]).undo()).toBeNull();
  });

  test('un choix non enregistré revient juste après la photo en cours, une seule fois', () => {
    const deck = new Deck([photo('a'), photo('b'), photo('c')]);
    deck.choose();
    deck.putBack('a');
    deck.putBack('a');
    expect(deck.current?.id).toBe('b');
    expect(ids(deck.next(5))).toEqual(['a', 'c']);
    expect(deck.progress.seen).toBe(0);
    // Il n'y a plus rien à annuler : ce choix n'a jamais existé pour le serveur.
    expect(deck.undo()).toBeNull();
  });

  test('un échec sur la toute dernière photo la fait revenir', () => {
    const deck = new Deck([photo('a')]);
    deck.choose();
    deck.putBack('a');
    expect(deck.current?.id).toBe('a');
  });

  test('un échec qui arrive après « annuler » ne double pas la photo', () => {
    const deck = new Deck([photo('a'), photo('b')]);
    deck.choose();
    deck.undo();
    deck.putBack('a');
    expect(deck.current?.id).toBe('a');
    expect(ids(deck.next(5))).toEqual(['b']);
  });

  test('les photos ajoutées pendant le tri arrivent à la fin, sans déranger', () => {
    const deck = new Deck([photo('a'), photo('b')]);
    deck.choose();
    // Le serveur connaît déjà mon vote sur « a ». « z » vient d'être envoyée par quelqu'un.
    deck.sync([photo('z'), photo('a', 1), photo('b')]);
    expect(deck.current?.id).toBe('b');
    expect(ids(deck.next(5))).toEqual(['z']);
    expect(deck.progress).toEqual({ seen: 1, total: 3 });
  });

  test('une photo supprimée pendant le tri disparaît de la pile', () => {
    const deck = new Deck([photo('a'), photo('b'), photo('c')]);
    deck.sync([photo('b'), photo('c')]);
    expect(deck.current?.id).toBe('b');
    expect(deck.progress).toEqual({ seen: 0, total: 2 });
  });

  test('sync garde une photo que l’on vient de choisir, même si le serveur ne le sait pas encore', () => {
    const deck = new Deck([photo('a'), photo('b')]);
    deck.choose();
    deck.sync([photo('a'), photo('b')]);
    expect(deck.current?.id).toBe('b');
    expect(deck.next(5)).toEqual([]);
  });
});
