import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { Router } from 'wouter';
import { likedBy, pageTitle } from '../../src/format.ts';
import { Welcome } from '../../src/pages/Welcome.tsx';
import { todosOf } from '../../src/timeline/todos.ts';
import { CHOICES } from '../../src/ui/votes.ts';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('à faire', () => {
  test('réunit tout au même endroit, et ne montre que ce qui reste', () => {
    expect(todosOf({ unplaced: 295, uncertain: 1, duplicates: 60 })).toEqual([
      { kind: 'unplaced', text: "295 photos n'ont pas de date" },
      { kind: 'uncertain', text: '1 photo a une date à vérifier' },
      { kind: 'duplicates', text: '60 photos sont en double' },
    ]);
    expect(todosOf({ unplaced: 0, uncertain: 0, duplicates: 0 })).toEqual([]);
  });
});

test('le tri et la photo ouverte partagent les mêmes choix, dans le sens du glissement', () => {
  expect(CHOICES.map(({ value }) => value)).toEqual([-1, 0, 1]);
  for (const page of ['src/pages/Sort.tsx', 'src/viewer/Viewer.tsx']) {
    expect(read(page)).toContain('CHOICES.map');
    expect(read(page)).not.toMatch(/ArrowDown|ThumbsDown|\bMinus\b/);
  }
});

test('likedBy écrit les prénoms, et « toi » en dernier', () => {
  const members = [{ id: 'p', name: 'Papa' }, { id: 'l', name: 'Léa' }, { id: 'm', name: 'Moi' }];
  expect(likedBy(['p', 'm', 'l'], members, 'm', true)).toBe('Aimée par Papa, Léa et toi');
  // Le choix affiché compte tout de suite, avant la réponse du serveur.
  expect(likedBy(['p'], members, 'm', true)).toBe('Aimée par Papa et toi');
  expect(likedBy(['p', 'm'], members, 'm', false)).toBe('Aimée par Papa');
  expect(likedBy(['parti'], members, 'm', false)).toBe('');
});

test("aucune fenêtre du navigateur ne s'ouvre pour confirmer", () => {
  expect(read('src/ui/comments.tsx')).not.toMatch(/\bconfirm\(/);
});

describe('contour des champs', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light! + 0.05) / (dark! + 0.05);
  };
  const token = (name: string) =>
    new RegExp(`--${name}: light-dark\\((#\\w{6}), (#\\w{6})\\)`).exec(read('src/styles/tokens.css'))!.slice(1);

  test.each([['clair', 0], ['sombre', 1]] as const)('se voit en mode %s (3 pour 1 au minimum)', (_, mode) => {
    for (const behind of ['page', 'surface']) {
      expect(contrast(token('field-line')[mode]!, token(behind)[mode]!)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('onglet du navigateur', () => {
  test('porte le nom du voyage', () => {
    expect(pageTitle('Afrique du Sud')).toBe('Afrique du Sud – Album');
    expect(pageTitle()).toBe('Album');
  });

  test('a une icône, sur ordinateur et sur téléphone', () => {
    const html = read('index.html');
    expect(html).toContain('<link rel="icon" href="/icon.svg"');
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png"');
    expect(read('public/icon.svg')).toContain('<svg');
    expect(readFileSync(new URL('../../public/apple-touch-icon.png', import.meta.url)).subarray(1, 4).toString()).toBe('PNG');
  });
});

test("le titre de l'accueil se lit d'une traite", () => {
  const html = renderToStaticMarkup(h(Router, { ssrPath: '/', children: h(Welcome) }));
  const title = /<h1[^>]*>(.*?)<\/h1>/s.exec(html)![1]!.replace(/<[^>]+>/g, '');
  expect(title).toBe('Notre album d’Afrique du Sud !');
});
