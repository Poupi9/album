import { expect, test } from 'vitest';
import { selectRange, toggle } from '../../src/timeline/selection.ts';

const order = ['a', 'b', 'c', 'd', 'e'];
const list = (selection: Set<string>) => [...selection].sort().join('');

test('toucher une photo la choisit, la toucher encore la retire', () => {
  const one = toggle(new Set(['a']), 'b');
  expect(list(one)).toBe('ab');
  expect(list(toggle(one, 'a'))).toBe('b');
});

test('glisser choisit tout ce qui est entre les deux photos, dans les deux sens', () => {
  expect(list(selectRange(order, new Set(['a']), 'b', 'd', true))).toBe('abcd');
  expect(list(selectRange(order, new Set(), 'd', 'b', true))).toBe('bcd');
});

test('revenir en arrière rend les photos à leur état de départ', () => {
  const base = new Set(['c']);
  selectRange(order, base, 'a', 'e', true);
  expect(list(selectRange(order, base, 'a', 'b', true))).toBe('abc');
});

test('glisser depuis une photo choisie retire au lieu d’ajouter', () => {
  expect(list(selectRange(order, new Set(order), 'b', 'd', false))).toBe('ae');
});

test('une photo de départ disparue ne choisit que la photo touchée', () => {
  expect(list(selectRange(order, new Set(), 'z', 'c', true))).toBe('c');
});
