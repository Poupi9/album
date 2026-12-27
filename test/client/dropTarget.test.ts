import { describe, expect, test } from 'vitest';
import { dropSide, isSameSpot, nearestIndex, scrollSpeed } from '../../src/timeline/dropTarget.ts';

test('dropSide : la moitié du doigt décide du côté', () => {
  const rect = { left: 100, width: 200 };
  expect(dropSide(rect, 101)).toBe('before');
  expect(dropSide(rect, 199)).toBe('before');
  expect(dropSide(rect, 201)).toBe('after');
  expect(dropSide(rect, 299)).toBe('after');
});

describe('nearestIndex', () => {
  const rect = (left: number, top: number) => ({ left, top, right: left + 100, bottom: top + 100 });
  // Deux rangées ; la seconde n'a qu'une photo.
  const rects = [rect(0, 0), rect(110, 0), rect(0, 110)];

  test('trouve la photo sous le doigt', () => {
    expect(nearestIndex(rects, 150, 50)).toBe(1);
  });

  test('dans le vide en bout de rangée, prend la dernière photo de cette rangée', () => {
    expect(nearestIndex(rects, 300, 160)).toBe(2);
  });

  test('sans photo, renvoie -1', () => {
    expect(nearestIndex([], 0, 0)).toBe(-1);
  });
});

test('isSameSpot : reposer la photo où elle était ne change rien', () => {
  const day = ['a', 'b', 'c'];
  expect(isSameSpot(day, ['b'], 'b', 'before')).toBe(true);
  expect(isSameSpot(day, ['b'], 'a', 'after')).toBe(true);
  expect(isSameSpot(day, ['b'], 'c', 'before')).toBe(true);
  expect(isSameSpot(day, ['b'], 'a', 'before')).toBe(false);
  expect(isSameSpot(day, ['b'], 'c', 'after')).toBe(false);
  // La photo vient d'une autre journée : c'est toujours un vrai déplacement.
  expect(isSameSpot(day, ['z'], 'c', 'after')).toBe(false);
});

test('scrollSpeed : défile seulement près des bords, de plus en plus vite', () => {
  expect(scrollSpeed(400, 800)).toBe(0);
  expect(scrollSpeed(79, 800)).toBeLessThan(0);
  expect(scrollSpeed(10, 800)).toBeLessThan(scrollSpeed(60, 800));
  expect(scrollSpeed(795, 800)).toBeGreaterThan(scrollSpeed(730, 800));
  // Le doigt peut sortir de l'écran : la vitesse reste bornée.
  expect(scrollSpeed(-500, 800)).toBe(scrollSpeed(0, 800));
  expect(scrollSpeed(2000, 800)).toBe(scrollSpeed(800, 800));
});

test('isSameSpot : un groupe déjà réuni à cet endroit ne bouge pas', () => {
  const day = ['a', 'b', 'c', 'd'];
  expect(isSameSpot(day, ['b', 'c'], 'a', 'after')).toBe(true);
  expect(isSameSpot(day, ['b', 'c'], 'd', 'before')).toBe(true);
  expect(isSameSpot(day, ['b', 'c'], 'b', 'before')).toBe(true);
  // Éparpillées, elles se rassemblent : c'est un vrai déplacement.
  expect(isSameSpot(day, ['a', 'c'], 'b', 'after')).toBe(false);
  expect(isSameSpot(day, ['b', 'z'], 'a', 'after')).toBe(false);
});
