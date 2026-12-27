import { describe, expect, test } from 'vitest';
import type { Photo } from '../../shared/types.ts';
import { count, formatDateRange, formatInstant, fromDateInput, toDateInput } from '../../src/format.ts';
import { inviteMessage, inviteTokenOf, safeNext } from '../../src/invite.ts';
import { applyMove, applyVote } from '../../src/photoCache.ts';

const photo = (id: string, sortAt: number, extra: Partial<Photo> = {}) =>
  ({ id, sortAt, likes: 0, dislikes: 0, myVote: null, takenAtSource: 'file', ...extra }) as Photo;

describe('applyVote', () => {
  test('passer de « j’aime » à « je n’aime pas » déplace une voix', () => {
    const [result] = applyVote([photo('a', 1, { likes: 3, myVote: 1 })], 'a', -1);
    expect(result).toMatchObject({ likes: 2, dislikes: 1, myVote: -1 });
  });

  test('neutre et annulation retirent la voix', () => {
    const before = [photo('a', 1, { likes: 1, myVote: 1 }), photo('b', 2)];
    expect(applyVote(before, 'a', 0)[0]).toMatchObject({ likes: 0, dislikes: 0, myVote: 0 });
    expect(applyVote(before, 'a', null)[0]).toMatchObject({ likes: 0, myVote: null });
    expect(applyVote(before, 'a', 1)[0]).toMatchObject({ likes: 1, myVote: 1 });
    expect(applyVote(before, 'a', 0)[1]).toBe(before[1]);
  });
});

test('applyMove remet les photos dans l’ordre et marque seulement celle déplacée', () => {
  const before = [photo('a', 10), photo('b', 20), photo('c', 30)];
  const after = applyMove(before, ['c'], [{ id: 'c', sortAt: 11 }, { id: 'b', sortAt: 21 }]);
  expect(after.map((item) => [item.id, item.sortAt, item.takenAtSource])).toEqual([
    ['a', 10, 'file'],
    ['c', 11, 'manual'],
    ['b', 21, 'file'],
  ]);
});

describe('textes', () => {
  test('dates du voyage', () => {
    expect(formatDateRange('2026-07-12', '2026-07-20')).toMatch(/^12\D+20 juillet 2026$/);
    expect(formatDateRange('2026-07-12', '2026-07-12')).toBe('12 juillet 2026');
    expect(formatDateRange('2026-07-12', null)).toBe('12 juillet 2026');
    expect(formatDateRange(null, null)).toBe('');
  });

  test('pluriels, avec zéro au singulier comme en français', () => {
    expect(count(0, 'photo')).toBe('0 photo');
    expect(count(1, 'photo')).toBe('1 photo');
    expect(count(2, 'photo')).toBe('2 photos');
    expect(count(1500, 'photo')).toMatch(/^1\s500 photos$/);
  });

  test('l’heure d’une photo ne dépend pas du fuseau de l’ordinateur', () => {
    expect(formatInstant(Date.UTC(2026, 6, 15, 23, 5))).toBe('mercredi 15 juillet 2026 à 23:05');
  });
});

test('le champ « changer la date » garde l’heure exacte, sans fuseau', () => {
  const at = Date.UTC(2026, 6, 15, 23, 5);
  expect(toDateInput(at)).toBe('2026-07-15T23:05');
  expect(fromDateInput('2026-07-15T23:05')).toBe(at);
  expect(fromDateInput('')).toBeNull();
});

describe('invitation', () => {
  test('après la connexion, ne renvoie jamais vers un autre site', () => {
    expect(safeNext('/rejoindre/ABCDEFGH')).toBe('/rejoindre/ABCDEFGH');
    for (const bad of [null, '', 'https://pirate.fr', '//pirate.fr', '/\\pirate.fr', 'javascript:alert(1)']) {
      expect(safeNext(bad)).toBe('/');
    }
  });

  test('un seul lien suffit : le message ne demande ni code ni mot de passe', () => {
    const token = '0123456789abcdef'.repeat(2);
    const text = inviteMessage({ title: 'Dolomites', token, origin: 'https://album.fr' });
    expect(text).toContain('« Dolomites »');
    expect(text).toContain(`https://album.fr/invitation/${token}`);
    expect(text).not.toMatch(/mot de passe|code/i);
  });

  test("l'inscription reconnaît une invitation dans l'adresse de retour", () => {
    const token = '0123456789abcdef'.repeat(2);
    expect(inviteTokenOf(`/invitation/${token}`)).toBe(token);
    for (const other of ['/', '/invitation/', '/invitation/abc', `/x/invitation/${token}`]) {
      expect(inviteTokenOf(other)).toBeNull();
    }
  });
});
