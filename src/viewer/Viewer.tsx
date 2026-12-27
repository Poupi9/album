import { BookImage, CalendarClock, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react';
import { animate, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Toaster } from 'sonner';
import { isUnplaced } from '../../shared/arrange.ts';
import type { AlbumDetail, DateSource, Photo, Vote } from '../../shared/types.ts';
import { chooseCover, photoUrl, useComments, useLikes, useMe, useMove, useTrash, useVote } from '../data.ts';
import { count, formatInstant, fromDateInput, likedBy, toDateInput } from '../format.ts';
import { decide } from '../sort/decide.ts';
import { Comments } from '../ui/comments.tsx';
import { Dialog, Field, Form } from '../ui/controls.tsx';
import { CHOICES } from '../ui/votes.ts';

const DATE_NOTES: Record<DateSource, string | null> = {
  exif: null,
  manual: 'Placée à la main.',
  filename: 'Date lue dans le nom du fichier, à vérifier.',
  file: "Cette photo n'a pas gardé sa date.",
};

function Votes({ album, photo }: { album: AlbumDetail; photo: Photo }) {
  const vote = useVote(album.id);
  const myId = useMe().data?.id ?? '';
  const iLike = photo.myVote === 1;
  const { data: likes = [] } = useLikes(photo.id, photo.likes - Number(iLike));
  const counts: Record<Vote, number | null> = { 1: photo.likes, 0: null, [-1]: photo.dislikes };
  return (
    <div className="votes-block">
      <div className="votes" role="group" aria-label="Ton avis">
        {CHOICES.map(({ value, label, icon: Icon }) => {
          const mine = photo.myVote === value;
          return (
            <button
              key={value}
              type="button"
              className="button"
              aria-pressed={mine}
              aria-label={label}
              title={label}
              // Appuyer une seconde fois retire le choix.
              onClick={() => vote(photo.id, mine ? null : value)}
            >
              <Icon size={18} fill={mine && value !== 0 ? 'currentColor' : 'none'} />
              {counts[value] !== null && <span className="numbers">{counts[value]}</span>}
            </button>
          );
        })}
      </div>
      {photo.likes > 0 && <p className="soft small liked-by">{likedBy(likes, album.members, myId, iLike)}</p>}
    </div>
  );
}

function Stage({
  photos,
  index,
  onNavigate,
}: {
  photos: Photo[];
  index: number;
  onNavigate: (id: string) => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const reduceMotion = useReducedMotion();
  const current = photos[index]!;
  const previous = photos[index - 1];
  const next = photos[index + 1];

  // La photo suivante devient celle du milieu : on recentre dans la même image.
  useLayoutEffect(() => x.jump(0), [current.id, x]);

  const release = (velocity: number) => {
    const { width, height } = stage.current!.getBoundingClientRect();
    const choice = decide({ dx: x.get(), dy: 0, vx: velocity, vy: 0, width, height });
    const target = choice === 1 ? previous : choice === -1 ? next : undefined;
    if (target && reduceMotion) return onNavigate(target.id);
    animate(x, target ? choice! * width : 0, {
      type: 'spring',
      duration: 0.35,
      bounce: target ? 0 : 0.15,
      velocity,
      onComplete: () => target && onNavigate(target.id),
    });
  };

  return (
    <div className="viewer-stage" ref={stage}>
      <motion.div
        className="viewer-track"
        style={{ x }}
        drag="x"
        dragMomentum={false}
        dragElastic={0.2}
        dragConstraints={{ left: next ? -9999 : 0, right: previous ? 9999 : 0 }}
        onDragEnd={(_, info) => release(info.velocity.x)}
      >
        {[previous, current, next].map(
          (photo, i) =>
            photo && (
              <img
                key={photo.id}
                src={photoUrl(photo.albumKey)}
                alt={photo === current ? `Photo du ${formatInstant(photo.sortAt)}` : ''}
                draggable={false}
                style={{ left: `${(i - 1) * 100}%`, backgroundImage: `url(${photoUrl(photo.thumbKey)})` }}
              />
            ),
        )}
      </motion.div>
      {previous && (
        <button className="icon-button viewer-previous" aria-label="Photo précédente" onClick={() => onNavigate(previous.id)}>
          <ChevronLeft size={26} />
        </button>
      )}
      {next && (
        <button className="icon-button viewer-next" aria-label="Photo suivante" onClick={() => onNavigate(next.id)}>
          <ChevronRight size={26} />
        </button>
      )}
    </div>
  );
}

function Panel({ album, photo }: { album: AlbumDetail; photo: Photo }) {
  const comments = useComments({ photoId: photo.id });
  const move = useMove(album.id);
  const { remove } = useTrash(album.id);
  const [changingDate, setChangingDate] = useState(false);
  const isCover = album.coverPhotoId === photo.id;
  const uploader = album.members.find((member) => member.id === photo.uploaderId);
  const dateNote = photo.aiPlaced
    ? "Rangée par l'IA d'après une photo de la même scène, à vérifier."
    : DATE_NOTES[photo.takenAtSource];

  return (
    <aside className="viewer-panel">
      <div>
        <h2>{isUnplaced(photo) ? 'Sans date' : formatInstant(photo.sortAt)}</h2>
        {uploader && <p className="soft">Envoyée par {uploader.name}</p>}
        {dateNote && <p className="soft small">{dateNote}</p>}
      </div>
      <Votes album={album} photo={photo} />
      <section className="stack" style={{ gap: 12 }}>
        <h3 className="visually-hidden">{count(photo.commentCount, 'souvenir')}</h3>
        {comments.isError && <p className="form-error">Les souvenirs n'ont pas pu être chargés.</p>}
        <Comments albumId={album.id} target={{ photoId: photo.id }} comments={comments.data ?? []} />
      </section>
      <div className="row">
        <button className="button" onClick={() => setChangingDate(true)}>
          <CalendarClock size={18} /> Changer la date
        </button>
        <button
          className="button"
          aria-pressed={isCover}
          onClick={() => void chooseCover(album.id, isCover ? null : photo.id)}
        >
          <BookImage size={18} /> {isCover ? 'Retirer de la couverture' : 'Mettre en couverture'}
        </button>
        <button className="button danger" disabled={remove.isPending} onClick={() => remove.mutate(photo.id)}>
          <Trash2 size={18} /> Supprimer
        </button>
      </div>
      {changingDate && (
        <Dialog title="Changer la date" onClose={() => setChangingDate(false)}>
          <Form
            submit="Enregistrer"
            action={async ({ at }) => {
              const time = fromDateInput(at ?? '');
              if (time === null) throw new Error('Cette date est incomplète.');
              move.mutate({ photoId: photo.id, at: time });
              setChangingDate(false);
            }}
          >
            <Field
              label="Date et heure, sur place"
              name="at"
              type="datetime-local"
              defaultValue={toDateInput(photo.sortAt)}
              required
            />
          </Form>
        </Dialog>
      )}
    </aside>
  );
}

export function Viewer({
  album,
  photos,
  photoId,
  onNavigate,
  onClose,
}: {
  album: AlbumDetail;
  photos: Photo[];
  photoId: string;
  onNavigate: (id: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const index = photos.findIndex((photo) => photo.id === photoId);
  const lastIndex = useRef<number | null>(null);

  useEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    // Sinon le navigateur choisit « Photo précédente », et Entrée changerait de photo.
    element.focus();
    return () => element.close();
  }, []);

  useEffect(() => {
    if (index !== -1) {
      lastIndex.current = index;
      return;
    }
    // La photo vient d'être supprimée ou de quitter le filtre : on passe à la suivante.
    const fallback = lastIndex.current === null ? undefined : photos[Math.min(lastIndex.current, photos.length - 1)];
    if (fallback) onNavigate(fallback.id);
    else onClose();
  });

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    const target = step && photos[index + step];
    if (target) onNavigate(target.id);
  };

  const photo = photos[index];
  return (
    <dialog
      ref={dialog}
      className="viewer"
      tabIndex={-1}
      aria-label="Photo"
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {photo && (
        <>
          <Stage photos={photos} index={index} onNavigate={onNavigate} />
          <button className="icon-button viewer-close" aria-label="Fermer" onClick={onClose}>
            <X size={24} />
          </button>
          <p className="viewer-count small numbers">
            {index + 1} / {photos.length}
          </p>
          <Panel key={photo.id} album={album} photo={photo} />
        </>
      )}
      {/* Une fenêtre modale passe au-dessus de tout : les messages doivent être dedans. */}
      <Toaster position="top-center" theme="system" />
    </dialog>
  );
}
