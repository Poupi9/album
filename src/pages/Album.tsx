import { Sparkles, Trash2 } from 'lucide-react';
import { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'wouter';
import { isUnplaced } from '../../shared/arrange.ts';
import { dayOf, groupByDay } from '../../shared/days.ts';
import { placePhotos } from '../../shared/order.ts';
import type { AlbumDetail, Comment, Photo } from '../../shared/types.ts';
import { arrangePhotos, undoArrange, useArranging } from '../arrangePhotos.ts';
import { showMove, useComments, useMe, useMoveTogether, usePhotos } from '../data.ts';
import { count, formatDateRange } from '../format.ts';
import { isUncertain } from '../photoCache.ts';
import type { Side } from '../timeline/dropTarget.ts';
import { FilterBar } from '../timeline/FilterBar.tsx';
import { type Filter, filterPhotos } from '../timeline/filters.ts';
import { scrollToElement } from '../timeline/scrollTo.ts';
import { SelectBar } from '../timeline/SelectBar.tsx';
import { type Selection, selectRange, toggle } from '../timeline/selection.ts';
import { TodoButton } from '../timeline/TodoButton.tsx';
import { Timeline } from '../timeline/Timeline.tsx';
import { Failure, Loading } from '../ui/controls.tsx';
import { removeDuplicates, useDuplicates } from '../removeDuplicates.ts';
import { AddPhotos, DropZone } from '../upload/UploadPanel.tsx';
import { Viewer } from '../viewer/Viewer.tsx';

const NO_NOTES: Comment[] = [];
const NO_PHOTOS: Photo[] = [];

export function Album({ album, bar }: { album: AlbumDetail; bar: HTMLElement | null }) {
  const photos = usePhotos(album.id);
  const notes = useComments({ albumId: album.id });
  const { mutate: move } = useMoveTogether(album.id);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [wanted, setWanted] = useState<Filter>('all');
  const userId = useMe().data?.id ?? '';

  // La photo ouverte est dans l'adresse : le bouton retour du téléphone la ferme.
  const [search, setSearch] = useSearchParams();
  const openId = search.get('photo');
  const openedHere = useRef(false);
  const open = useCallback(
    (id: string) => {
      openedHere.current = true;
      setSearch({ photo: id });
    },
    [setSearch],
  );
  const close = () => {
    if (openedHere.current) history.back();
    else setSearch({}, { replace: true });
  };

  const lastOpen = useRef(openId);
  useEffect(() => {
    const previous = lastOpen.current;
    lastOpen.current = openId;
    if (openId || !previous) return;
    document
      .querySelector(`[data-photo="${CSS.escape(previous)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [openId]);

  const all = photos.data;
  const drop = useCallback(
    (ids: string[], anchorId: string, side: Side) => {
      const anchor = all?.find((photo) => photo.id === anchorId);
      if (!all || !anchor) return;
      const day = dayOf(anchor.sortAt);
      const slots = all.filter((photo) => dayOf(photo.sortAt) === day);
      showMove(album.id, ids, placePhotos(slots, ids, anchorId, side));
      move({ ids, anchorId, side });
      setSelection((current) => current && new Set());
    },
    [all, album.id, move],
  );

  const uncertain = useMemo(() => all?.filter(isUncertain) ?? [], [all]);
  const unplaced = useMemo(() => all?.filter(isUnplaced) ?? [], [all]);
  // Le même ordre que la page, pour passer d'une photo à l'autre dans la visionneuse.
  const ordered = useMemo(
    () => [...(all?.filter((photo) => !isUnplaced(photo)) ?? []), ...unplaced],
    [all, unplaced],
  );
  const duplicates = useDuplicates(album.id, all ?? NO_PHOTOS);
  const [cleaning, setCleaning] = useState(false);
  const clean = async () => {
    setCleaning(true);
    await removeDuplicates(album.id);
    setCleaning(false);
  };
  const arranging = useArranging(album.id);
  const kept = useMemo(() => filterPhotos(ordered, wanted, userId), [ordered, wanted, userId]);
  // La dernière photo d'un filtre vient d'en sortir : on revient à tout l'album.
  const filter = kept.length > 0 ? wanted : 'all';
  const filtered = filter !== 'all';
  const shown = filtered ? kept : ordered;
  const checking = filter === 'uncertain';
  const changeFilter = (next: Filter) => {
    setWanted(next);
    // Une photo choisie puis cachée serait déplacée sans qu'on le voie.
    setSelection((current) => current && new Set());
  };
  const days = useMemo(() => groupByDay(all?.filter((photo) => !isUnplaced(photo)) ?? []), [all]);

  // Un filtre peut cacher la journée demandée : on l'enlève, puis on y va.
  const [destination, setDestination] = useState<{ selector: string } | null>(null);
  const goTo = useCallback((day: string | null) => {
    setWanted('all');
    setDestination({ selector: day ? `[data-day="${day}"]` : '#sans-date' });
  }, []);
  useEffect(() => {
    const target = destination && document.querySelector(destination.selector);
    if (target) scrollToElement(target);
  }, [destination]);

  // Lu au moment du clic : la fonction ne change jamais, donc choisir une photo
  // ne redessine pas les 2 000 autres.
  const latest = useRef({ selection, shown });
  latest.current = { selection, shown };
  const lastTapped = useRef<string | null>(null);
  const tap = useCallback(
    (id: string, event: MouseEvent) => {
      const current = latest.current;
      const withKeyboard = event.shiftKey || event.metaKey || event.ctrlKey;
      if (!current.selection && !withKeyboard) return open(id);
      const base = current.selection ?? new Set<string>();
      const order = current.shown.map((photo) => photo.id);
      setSelection(
        event.shiftKey && lastTapped.current
          ? selectRange(order, base, lastTapped.current, id, true)
          : toggle(base, id),
      );
      lastTapped.current = id;
    },
    [open],
  );
  const stopSelecting = () => {
    setSelection(null);
    lastTapped.current = null;
  };
  const selecting = selection !== null;
  useEffect(() => {
    if (!selecting) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Pendant un déplacement, Échap annule seulement le déplacement.
      const busy = document.querySelector('.is-dragging, dialog[open]');
      if (event.key === 'Escape' && !busy) stopSelecting();
    };
    addEventListener('keydown', onKeyDown, true);
    return () => removeEventListener('keydown', onKeyDown, true);
  }, [selecting]);

  if (photos.isPending) return <Loading />;
  if (photos.isLoadingError) return <Failure error={photos.error} retry={() => void photos.refetch()} />;

  return (
    <main className="page wide">
      <DropZone albumId={album.id} />
      {photos.data.length === 0 ? (
        <div className="empty">
          <h1>{album.title}</h1>
          <p className="soft">
            Ajoute tes photos : elles se rangeront toutes seules par jour et par heure. Sur
            ordinateur, tu peux aussi déposer un dossier entier ici.
          </p>
          <AddPhotos albumId={album.id} primary />
        </div>
      ) : (
        <>
          <header className="page-head">
            <div>
              <h1>{album.title}</h1>
              <p className="soft">
                {[
                  formatDateRange(album.startDate, album.endDate),
                  count(photos.data.length, 'photo'),
                  count(album.memberCount, 'personne'),
                ]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            </div>
            <div className="head-actions">
              <AddPhotos albumId={album.id} primary />
              <TodoButton
                howMany={{ unplaced: unplaced.length, uncertain: uncertain.length, duplicates: duplicates.length }}
                actions={(kind, closeTodos) => {
                  const then = (act: () => void) => () => {
                    closeTodos();
                    act();
                  };
                  if (kind === 'duplicates') {
                    return (
                      <button className="button" disabled={cleaning} onClick={then(() => void clean())}>
                        <Trash2 size={18} /> Supprimer les doublons
                      </button>
                    );
                  }
                  if (kind === 'uncertain') {
                    return (
                      <button className="button" onClick={then(() => changeFilter('uncertain'))}>
                        Les voir
                      </button>
                    );
                  }
                  return (
                    <>
                      <button className="button" onClick={then(() => goTo(null))}>
                        Les voir
                      </button>
                      <button
                        className="button"
                        disabled={arranging !== null}
                        onClick={then(() => void arrangePhotos(album.id))}
                      >
                        <Sparkles size={18} /> Ranger avec l'IA
                      </button>
                    </>
                  );
                }}
              />
            </div>
          </header>
          {arranging && (
            <div className="notice">
              <p className="numbers" role="status">
                L'IA regarde les photos : {arranging.done} sur {arranging.total || photos.data.length}. Garde
                cette page ouverte.
              </p>
            </div>
          )}
          {checking && (
            <div className="notice">
              <p>Ouvre une photo pour corriger sa date.</p>
              <div className="row">
                {uncertain.some((photo) => photo.aiPlaced) && (
                  <button className="button" onClick={() => void undoArrange(album.id)}>
                    Annuler le rangement de l'IA
                  </button>
                )}
                <button className="button" onClick={() => changeFilter('all')}>
                  Tout afficher
                </button>
              </div>
            </div>
          )}
          {!checking && <FilterBar photos={photos.data} userId={userId} value={filter} onChange={changeFilter} />}
          <Timeline
            albumId={album.id}
            photos={shown}
            notes={(!filtered && notes.data) || NO_NOTES}
            movable={!filtered}
            selection={selection}
            onSelect={setSelection}
            onTap={tap}
            onDrop={drop}
          />
          <SelectBar
            bar={bar}
            albumId={album.id}
            days={days}
            unplacedCount={unplaced.length}
            onGoTo={goTo}
            selected={selection && shown.filter((photo) => selection.has(photo.id)).map((photo) => photo.id)}
            onStart={() => setSelection(new Set())}
            onClear={() => setSelection(new Set())}
            onStop={stopSelecting}
          />
        </>
      )}
      {openId && (
        <Viewer
          album={album}
          photos={shown}
          photoId={openId}
          onNavigate={(id) => setSearch({ photo: id }, { replace: true })}
          onClose={close}
        />
      )}
    </main>
  );
}
