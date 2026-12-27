import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Advice, isIOS, needsAdvice } from '../../src/upload/advice.tsx';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9)';

test("reconnaît l'iPhone et l'iPad, qui se présente comme un Mac", () => {
  expect(isIOS(IPHONE, 5)).toBe(true);
  expect(isIOS(IPAD, 5)).toBe(true);
  expect(isIOS(IPAD, 0)).toBe(false);
  expect(isIOS(ANDROID, 5)).toBe(false);
});

test('sur iPhone le message revient à chaque ajout, ailleurs seulement la première fois', () => {
  expect(needsAdvice({ seen: true, ios: true })).toBe(true);
  expect(needsAdvice({ seen: false, ios: false })).toBe(true);
  expect(needsAdvice({ seen: true, ios: false })).toBe(false);
});

test("sur iPhone, prévient de l'attente sans rien afficher", () => {
  const html = renderToStaticMarkup(h(Advice, { seen: true, ios: true }));
  expect(html).toContain('20 à 30 photos à la fois');
  expect(html).toContain('sans rien afficher');
  expect(html).not.toContain('WhatsApp');
});

test("la première fois, garde les conseils sur la date et le lieu ; pas d'attente hors iPhone", () => {
  const first = renderToStaticMarkup(h(Advice, { seen: false, ios: true }));
  expect(first).toContain('WhatsApp');
  expect(first).toContain('sans rien afficher');
  const computer = renderToStaticMarkup(h(Advice, { seen: false, ios: false }));
  expect(computer).toContain('WhatsApp');
  expect(computer).not.toContain('sans rien afficher');
});
