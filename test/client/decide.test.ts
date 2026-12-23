import { describe, expect, test } from 'vitest';
import { decide, voteForKey } from '../../src/sort/decide.ts';

const swipe = (gesture: Partial<Parameters<typeof decide>[0]>) =>
  decide({ dx: 0, dy: 0, vx: 0, vy: 0, width: 400, height: 800, ...gesture });

describe('decide', () => {
  test('droite, gauche et bas, une fois assez loin', () => {
    expect(swipe({ dx: 141 })).toBe(1);
    expect(swipe({ dx: -141 })).toBe(-1);
    expect(swipe({ dy: 201 })).toBe(0);
  });

  test('un petit geste lent ne décide rien', () => {
    expect(swipe({})).toBeNull();
    expect(swipe({ dx: 139 })).toBeNull();
    expect(swipe({ dy: 199 })).toBeNull();
  });

  test('un geste court mais rapide décide', () => {
    expect(swipe({ dx: 40, vx: 600 })).toBe(1);
    expect(swipe({ dx: -40, vx: -600 })).toBe(-1);
    expect(swipe({ dy: 40, vy: 600 })).toBe(0);
  });

  test('vers le haut ne décide jamais', () => {
    expect(swipe({ dy: -500, vy: -900 })).toBeNull();
  });

  test('une carte ramenée en arrière au dernier moment ne décide rien', () => {
    expect(swipe({ dx: 200, vx: -600 })).toBeNull();
    expect(swipe({ dx: -200, vx: 600 })).toBeNull();
    expect(swipe({ dy: 300, vy: -600 })).toBeNull();
  });

  test("un léger recul du doigt au moment de lâcher n'annule pas", () => {
    expect(swipe({ dx: 200, vx: -30 })).toBe(1);
  });

  test("en diagonale, l'axe le plus parcouru l'emporte", () => {
    expect(swipe({ dx: 220, dy: 210 })).toBe(1);
    expect(swipe({ dx: 150, dy: 260 })).toBe(0);
  });
});

test('au clavier, une touche gardée enfoncée ne vote qu’une fois', () => {
  expect(voteForKey({ key: 'ArrowRight', repeat: false })).toBe(1);
  expect(voteForKey({ key: 'ArrowLeft', repeat: false })).toBe(-1);
  expect(voteForKey({ key: 'ArrowDown', repeat: false })).toBe(0);
  expect(voteForKey({ key: 'ArrowRight', repeat: true })).toBeNull();
  expect(voteForKey({ key: 'a', repeat: false })).toBeNull();
});
