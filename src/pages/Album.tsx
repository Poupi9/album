import { Sparkles, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'wouter';
import { isUnplaced } from '../../shared/arrange.ts';
import { dayOf } from '../../shared/days.ts';
import { placePhoto } from '../../shared/order.ts';
import type { AlbumDetail, Comment, Photo } from '../../shared/types.ts';
import { arrangePhotos, undoArrange, useArranging } from '../arrangePhotos.ts';
import { showMove, useComments, useMove, usePhotos } from '../data.ts';
import { count, formatDateRange } from '../format.ts';
import { isUncertain } from '../photoCache.ts';
import type { Side } from '../timeline/dropTarget.ts';
import { Timeline } from '../timeline/Timeline.tsx';
import { Failure, Loading } from '../ui/controls.tsx';
import { removeDuplicates, useDuplicates } from '../removeDuplicates.ts';
import { AddPhotos, DropZone } from '../upload/UploadPanel.tsx';
import { Viewer } from '../viewer/Viewer.tsx';

const NO_NOTES: Comment[] = [];
const NO_PHOTOS: Photo[] = [];

export function Album({ album }: { album: AlbumDetail }) {
  const photos = usePhotos(album.id);
  const notes = useComments({ albumId: album.id });
  const { mutate: move } = useMove(album.id);
  const [onlyUncertain, setOnlyUncertain] = useState(false);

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
    (photoId: string, anchorId: string, side: Side) => {
      const anchor = all?.find((photo) => photo.id === anchorId);
      if (!all || !anchor) return;
      const day = dayOf(anchor.sortAt);
      const slots = all.filter((photo) => dayOf(photo.sortAt) === day);
      showMove(album.id, photoId, placePhoto(slots, photoId, anchorId, side));
      move({ photoId, anchorId, side });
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
  const filtered = onlyUncertain && uncertain.length > 0;

  if (photos.isPending) return <Loading />;
  if (photos.isLoadingError) return <Failure error={photos.error} retry={() => void photos.refetch()} />;
  const shown = filtered ? uncertain : ordered;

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
            <AddPhotos albumId={album.id} primary />
          </header>
          {duplicates.length > 0 && !filtered && (
            <div className="notice">
              <p>{count(duplicates.length, 'photo est en double', 'photos sont en double')}.</p>
              <button className="button" disabled={cleaning} onClick={() => void clean()}>
                <Trash2 size={18} /> Supprimer les doublons
              </button>
            </div>
          )}
          {unplaced.length > 0 && !filtered && (
            <div className="notice">
              <p className="numbers" role="status">
                {arranging
                  ? `L'IA regarde les photos : ${arranging.done} sur ${arranging.total || photos.data.length}. Garde cette page ouverte.`
                  : `${count(unplaced.length, "photo n'a", "photos n'ont")} pas de date.`}
              </p>
              <div className="row">
                <button
                  className="button"
                  onClick={() => document.getElementById('sans-date')?.scrollIntoView()}
                >
                  Les voir
                </button>
                <button
                  className="button"
                  disabled={arranging !== null}
                  onClick={() => void arrangePhotos(album.id)}
                >
                  <Sparkles size={18} /> Ranger avec l'IA
                </button>
              </div>
            </div>
          )}
          {uncertain.length > 0 && (
            <div className="notice">
              <p>
                {filtered
                  ? 'Ouvre une photo pour corriger sa date.'
                  : `${count(uncertain.length, 'photo a une date', 'photos ont une date')} à vérifier.`}
              </p>
              <div className="row">
                {filtered && uncertain.some((photo) => photo.aiPlaced) && (
                  <button className="button" onClick={() => void undoArrange(album.id)}>
                    Annuler le rangement de l'IA
                  </button>
                )}
                <button className="button" onClick={() => setOnlyUncertain(!filtered)}>
                  {filtered ? 'Tout afficher' : 'Les voir'}
                </button>
              </div>
            </div>
          )}
          <Timeline
            albumId={album.id}
            photos={shown}
            notes={(!filtered && notes.data) || NO_NOTES}
            movable={!filtered}
            onOpen={open}
            onDrop={drop}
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
