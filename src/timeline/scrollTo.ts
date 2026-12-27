const MAX_TRIES = 30;
const STEADY_FRAMES = 3;

/**
 * Les journées loin de l'écran ont une hauteur estimée : en les approchant, le
 * navigateur les affiche et la cible se décale. On vise jusqu'à ce qu'elle tienne.
 */
export async function settleOn(page: {
  scroll: () => void;
  /** Où est la cible à l'écran. */
  offset: () => number;
  nextFrame: () => Promise<unknown>;
}): Promise<void> {
  let last = Number.NaN;
  let steady = 0;
  for (let i = 0; i < MAX_TRIES && steady < STEADY_FRAMES; i++) {
    page.scroll();
    await page.nextFrame();
    const now = Math.round(page.offset());
    steady = now === last ? steady + 1 : 0;
    last = now;
  }
}

export function scrollToElement(element: Element): void {
  void settleOn({
    scroll: () => element.scrollIntoView(),
    offset: () => element.getBoundingClientRect().top,
    nextFrame: () => new Promise((resolve) => requestAnimationFrame(resolve)),
  });
}
