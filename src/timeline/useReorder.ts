import { type RefObject, useEffect, useRef } from 'react';
import { dropSide, isSameSpot, nearestIndex, scrollSpeed, type Side } from './dropTarget.ts';
import { type Selection, selectRange } from './selection.ts';

const HOLD_MS = 300;
const TOLERANCE_PX = 8;
const GHOST_MAX_PX = 140;
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

interface Options {
  enabled: boolean;
  /** Toutes les photos, dans l'ordre affiché. */
  order: string[];
  /** null : on ne choisit pas de photos. */
  selection: Selection | null;
  onSelect: (selection: Selection) => void;
  onDrop: (ids: string[], anchorId: string, side: Side) => void;
}

interface Press {
  tile: HTMLElement;
  x: number;
  y: number;
  timer?: ReturnType<typeof setTimeout>;
}

interface Drag {
  /** Les photos déplacées, dans l'ordre affiché. */
  ids: string[];
  tile: HTMLElement;
  ghost: HTMLElement;
  bar: HTMLElement;
  /** Position du doigt dans la vignette flottante. */
  grabX: number;
  grabY: number;
  x: number;
  y: number;
  target: { id: string; side: Side } | null;
  frame: number;
}

/** Le doigt passe sur les photos pour les choisir. */
interface Sweep {
  fromId: string;
  lastId: string | null;
  /** Le choix avant le geste : revenir en arrière le rétablit. */
  base: Selection;
  add: boolean;
  x: number;
  y: number;
  frame: number;
}

const idOf = (tile: HTMLElement) => tile.dataset.photo!;
const tilesOf = (day: Element) => [...day.querySelectorAll<HTMLElement>('[data-photo]')];

/**
 * Déplacement des photos : appui long au doigt, glisser direct à la souris.
 * Pendant le choix, glisser depuis une photo non choisie (ou de côté, au doigt)
 * choisit toutes celles du chemin, comme dans Photos sur iPhone.
 * Tout est écrit dans le DOM sans passer par React, pour suivre le doigt.
 */
export function useReorder(container: RefObject<HTMLElement | null>, options: Options): void {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const root = container.current;
    if (!root) return;
    let press: Press | null = null;
    let drag: Drag | null = null;
    let sweep: Sweep | null = null;
    let swallowClick = false;
    /** Termine tout de suite l'animation du déplacement précédent. */
    let finishSettling: (() => void) | null = null;

    const forgetPress = () => {
      clearTimeout(press?.timer);
      press = null;
    };

    const placeGhost = ({ ghost, x, y, grabX, grabY }: Drag) => {
      ghost.style.transform = `translate(${x - grabX}px, ${y - grabY}px)`;
    };

    const findTarget = (current: Drag) => {
      const hit = document.elementFromPoint(current.x, current.y);
      const day = hit && root.contains(hit) ? hit.closest('[data-day]') : null;
      const tiles = day ? tilesOf(day) : [];
      // Hors d'une journée (photos sans date), il n'y a pas de place à prendre.
      const direct = day && hit?.closest<HTMLElement>('[data-photo]');
      const anchor =
        direct ??
        tiles[nearestIndex(tiles.map((tile) => tile.getBoundingClientRect()), current.x, current.y)];
      current.target = null;
      if (anchor) {
        const rect = anchor.getBoundingClientRect();
        const side = dropSide(rect, current.x);
        if (!isSameSpot(tiles.map(idOf), current.ids, idOf(anchor), side)) {
          current.target = { id: idOf(anchor), side };
          const x = side === 'before' ? rect.left - 3.5 : rect.right + 0.5;
          current.bar.style.transform = `translate(${x}px, ${rect.top}px)`;
          current.bar.style.height = `${rect.height}px`;
        }
      }
      current.bar.hidden = !current.target;
    };

    const followSweep = (current: Sweep) => {
      const hit = document.elementFromPoint(current.x, current.y);
      const tile = hit?.closest<HTMLElement>('[data-photo]');
      if (!tile || !root.contains(tile) || idOf(tile) === current.lastId) return;
      current.lastId = idOf(tile);
      const { order, onSelect } = latest.current;
      onSelect(selectRange(order, current.base, current.fromId, current.lastId, current.add));
    };

    const startSweep = (selection: Selection) => {
      const { tile, x, y } = press!;
      forgetPress();
      const fromId = idOf(tile);
      sweep = {
        fromId,
        lastId: null,
        base: selection,
        add: !selection.has(fromId),
        x,
        y,
        frame: requestAnimationFrame(followEdges),
      };
      lastFrame = performance.now();
      followSweep(sweep);
    };

    const endSweep = () => {
      if (!sweep) return;
      cancelAnimationFrame(sweep.frame);
      sweep = null;
      ignoreNextClick();
    };

    /** Le geste vient de finir : le clic qui suit n'ouvre rien. */
    const ignoreNextClick = () => {
      swallowClick = true;
      setTimeout(() => (swallowClick = false), 50);
    };

    let lastFrame = 0;
    const followEdges = (now: number) => {
      const gesture = drag ?? sweep;
      if (!gesture) return;
      const elapsed = Math.min(now - lastFrame, 50);
      lastFrame = now;
      const speed = scrollSpeed(gesture.y, innerHeight);
      if (speed) {
        scrollBy(0, speed * elapsed);
        if (drag) findTarget(drag);
        if (sweep) followSweep(sweep);
      }
      gesture.frame = requestAnimationFrame(followEdges);
    };

    const markMoving = (ids: string[]) => {
      const moving = new Set(ids);
      for (const tile of tilesOf(root)) tile.toggleAttribute('data-moving', moving.has(idOf(tile)));
    };

    const start = () => {
      if (!press || !latest.current.enabled) return forgetPress();
      finishSettling?.();
      const { tile, x, y } = press;
      forgetPress();
      const { order, selection } = latest.current;
      const ids = selection?.has(idOf(tile)) ? order.filter((id) => selection.has(id)) : [idOf(tile)];
      const rect = tile.getBoundingClientRect();
      const scale = Math.min(1, GHOST_MAX_PX / Math.max(rect.width, rect.height));
      const ghost = document.createElement('div');
      ghost.className = 'drag-ghost';
      ghost.style.width = `${rect.width * scale}px`;
      ghost.style.height = `${rect.height * scale}px`;
      ghost.appendChild(tile.querySelector('img')!.cloneNode());
      if (ids.length > 1) {
        const badge = document.createElement('span');
        badge.className = 'drag-count numbers';
        badge.textContent = String(ids.length);
        ghost.appendChild(badge);
      }
      const bar = document.createElement('div');
      bar.className = 'drag-bar';
      bar.hidden = true;
      // Dans la chronologie, pour hériter de la couleur du thème de l'album.
      root.appendChild(bar);
      root.appendChild(ghost);
      markMoving(ids);
      document.documentElement.classList.add('is-dragging');
      navigator.vibrate?.(10);
      drag = {
        ids,
        tile,
        ghost,
        bar,
        grabX: (x - rect.left) * scale,
        grabY: (y - rect.top) * scale,
        x,
        y,
        target: null,
        frame: requestAnimationFrame(followEdges),
      };
      lastFrame = performance.now();
      placeGhost(drag);
    };

    const settle = ({ ghost, tile }: Drag, moved: boolean) => {
      const finish = () => {
        if (finishSettling !== finish) return;
        finishSettling = null;
        ghost.remove();
        markMoving([]);
      };
      finishSettling = finish;
      if (!moved || matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
      // Deux images : le temps que la liste affiche la photo à sa nouvelle place.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          // Dans une autre journée, la photo a une nouvelle vignette.
          const landed = root.querySelector(`[data-photo="${CSS.escape(idOf(tile))}"]`);
          if (!landed || !ghost.isConnected) return finish();
          const to = landed.getBoundingClientRect();
          const scale = to.width / ghost.offsetWidth;
          ghost
            .animate(
              [
                { transform: ghost.style.transform },
                { transform: `translate(${to.left}px, ${to.top}px) scale(${scale})` },
              ],
              { duration: 200, easing: EASE_OUT, fill: 'forwards' },
            )
            .finished.then(finish, finish);
        }),
      );
    };

    const end = (commit: boolean) => {
      if (!drag) return;
      const finished = drag;
      drag = null;
      cancelAnimationFrame(finished.frame);
      finished.bar.remove();
      document.documentElement.classList.remove('is-dragging');
      ignoreNextClick();
      const target = commit ? finished.target : null;
      if (target) latest.current.onDrop(finished.ids, target.id, target.side);
      settle(finished, target !== null);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!event.isPrimary) {
        // Deuxième doigt : la personne zoome, elle ne déplace rien.
        forgetPress();
        endSweep();
        return end(false);
      }
      const tile = (event.target as Element).closest<HTMLElement>('[data-photo]');
      const { enabled, selection } = latest.current;
      if (!tile || event.button !== 0 || !(enabled || selection)) return;
      press = { tile, x: event.clientX, y: event.clientY };
      if (event.pointerType !== 'mouse' && enabled) press.timer = setTimeout(start, HOLD_MS);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (press) {
        const [dx, dy] = [event.clientX - press.x, event.clientY - press.y];
        if (Math.hypot(dx, dy) <= TOLERANCE_PX) return;
        const { selection } = latest.current;
        if (event.pointerType !== 'mouse') {
          // De haut en bas, le doigt fait défiler la page.
          if (!selection || Math.abs(dx) <= Math.abs(dy)) return forgetPress();
          startSweep(selection);
        } else if (selection && !selection.has(idOf(press.tile))) startSweep(selection);
        else start();
      }
      if (sweep) {
        sweep.x = event.clientX;
        sweep.y = event.clientY;
        followSweep(sweep);
      }
      if (!drag) return;
      drag.x = event.clientX;
      drag.y = event.clientY;
      placeGhost(drag);
      findTarget(drag);
    };

    const onPointerUp = () => {
      forgetPress();
      endSweep();
      end(true);
    };
    const onPointerCancel = () => {
      forgetPress();
      endSweep();
      end(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onPointerCancel();
    };
    // Sans cela, le navigateur ferait défiler la page pendant le déplacement.
    const onTouchMove = (event: TouchEvent) => {
      if ((drag || sweep) && event.cancelable) event.preventDefault();
    };
    // Sur Android, l'appui long ouvrirait le menu de l'image.
    const onContextMenu = (event: Event) => {
      if (drag || press?.timer) event.preventDefault();
    };
    const onDragStart = (event: Event) => event.preventDefault();
    const onClick = (event: Event) => {
      if (!swallowClick) return;
      event.preventDefault();
      event.stopPropagation();
    };

    root.addEventListener('pointerdown', onPointerDown);
    root.addEventListener('touchmove', onTouchMove, { passive: false });
    root.addEventListener('contextmenu', onContextMenu);
    root.addEventListener('dragstart', onDragStart);
    root.addEventListener('click', onClick, true);
    addEventListener('pointermove', onPointerMove);
    addEventListener('pointerup', onPointerUp);
    addEventListener('pointercancel', onPointerCancel);
    addEventListener('keydown', onKeyDown);
    return () => {
      onPointerCancel();
      finishSettling?.();
      root.removeEventListener('pointerdown', onPointerDown);
      root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('contextmenu', onContextMenu);
      root.removeEventListener('dragstart', onDragStart);
      root.removeEventListener('click', onClick, true);
      removeEventListener('pointermove', onPointerMove);
      removeEventListener('pointerup', onPointerUp);
      removeEventListener('pointercancel', onPointerCancel);
      removeEventListener('keydown', onKeyDown);
    };
  }, [container]);
}
