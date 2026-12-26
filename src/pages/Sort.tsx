import { ArrowDown, Heart, MessageCircle, ThumbsDown, Trash2, Undo2 } from 'lucide-react';
import {
  animate,
  AnimatePresence,
  motion,
  type MotionStyle,
  type PanInfo,
  useIsPresent,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import { type RefObject, useEffect, useReducer, useRef, useState } from 'react';
import { Link } from 'wouter';
import type { AlbumDetail, Photo, Vote } from '../../shared/types.ts';
import { photoUrl, useComments, usePendingVotes, usePhotos, useTrash, useVote } from '../data.ts';
import { count, formatInstant } from '../format.ts';
import { decide, voteForKey } from '../sort/decide.ts';
import { Deck } from '../sort/deck.ts';
import { Comments } from '../ui/comments.tsx';
import { Dialog, Failure, Loading } from '../ui/controls.tsx';

/** Ce qui vient de se passer, pour savoir comment les cartes entrent et sortent. */
interface Step {
  value: Vote;
  /** Au clavier, la carte change sans animation : on trie des centaines de photos. */
  animated: boolean;
  reduceMotion: boolean;
}

function awayFrom({ value, reduceMotion }: Step) {
  if (reduceMotion) return { opacity: 0 };
  return value === 0 ? { y: innerHeight } : { x: value * innerWidth * 1.1 };
}

const spring = { type: 'spring', duration: 0.35, bounce: 0 } as const;
const instant = { duration: 0 } as const;

const card = {
  waiting: { opacity: 0, scale: 0.96, x: 0, y: 0 },
  back: (step: Step) => (step.animated ? { scale: 1, ...awayFrom(step) } : { opacity: 0 }),
  front: (step: Step) => ({
    opacity: 1,
    scale: 1,
    x: 0,
    y: 0,
    transition: step.animated ? spring : instant,
  }),
  gone: (step: Step) => ({
    ...(step.animated ? awayFrom(step) : { opacity: 0 }),
    transition: step.animated ? spring : instant,
  }),
};

const strength = (distance: number) => Math.min(1, Math.max(0, (distance - 20) / 90));

function Card({
  photo,
  front,
  returning,
  step,
  order,
  area,
  onDecide,
}: {
  photo: Photo;
  front: boolean;
  returning: boolean;
  step: Step;
  order: number;
  area: RefObject<HTMLDivElement | null>;
  onDecide: (value: Vote) => void;
}) {
  const present = useIsPresent();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-400, 400], [-9, 9]);
  const horizontal = () => Math.abs(x.get()) >= Math.abs(y.get());
  const like = useTransform(() => (horizontal() ? strength(x.get()) : 0));
  const dislike = useTransform(() => (horizontal() ? strength(-x.get()) : 0));
  const neutral = useTransform(() => (horizontal() ? 0 : strength(y.get())));

  const release = (_: unknown, { velocity }: PanInfo) => {
    const { width, height } = area.current!.getBoundingClientRect();
    const value = decide({ dx: x.get(), dy: y.get(), vx: velocity.x, vy: velocity.y, width, height });
    if (value !== null) return onDecide(value);
    const back = { type: 'spring', duration: 0.4, bounce: 0.2 } as const;
    animate(x, 0, { ...back, velocity: velocity.x });
    animate(y, 0, { ...back, velocity: velocity.y });
  };

  return (
    <motion.div
      className="card"
      style={
        {
          x,
          y,
          rotate,
          zIndex: -order,
          pointerEvents: front && present ? 'auto' : 'none',
          '--ratio': photo.width / photo.height,
        } as MotionStyle
      }
      custom={step}
      variants={card}
      initial={returning ? 'back' : 'waiting'}
      animate={front ? 'front' : 'waiting'}
      exit="gone"
      drag={front && present}
      dragMomentum={false}
      onDragEnd={release}
      aria-hidden={!front || !present}
    >
      <img
        src={photoUrl(photo.albumKey)}
        alt={`Photo du ${formatInstant(photo.sortAt)}`}
        draggable={false}
        style={{ backgroundImage: `url(${photoUrl(photo.thumbKey)})` }}
      />
      <motion.span className="card-label like" style={{ opacity: like }} aria-hidden>
        J'aime
      </motion.span>
      <motion.span className="card-label dislike" style={{ opacity: dislike }} aria-hidden>
        Non
      </motion.span>
      <motion.span className="card-label neutral" style={{ opacity: neutral }} aria-hidden>
        Neutre
      </motion.span>
    </motion.div>
  );
}

function PhotoComments({ albumId, photo, onClose }: { albumId: string; photo: Photo; onClose: () => void }) {
  const comments = useComments({ photoId: photo.id });
  return (
    <Dialog title="Souvenirs" onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <Comments
          albumId={albumId}
          target={{ photoId: photo.id }}
          comments={comments.data ?? []}
          onSent={onClose}
        />
      </div>
    </Dialog>
  );
}

function Done({
  albumId,
  empty,
  canUndo,
  onUndo,
}: {
  albumId: string;
  empty: boolean;
  canUndo: boolean;
  onUndo: () => void;
}) {
  const saving = usePendingVotes(albumId);
  return (
    <div className="sort-done">
      <h1>{empty ? 'Rien à trier pour le moment' : 'Tu as tout trié'}</h1>
      <p className="soft">
        {empty
          ? "Les photos apparaîtront ici dès que quelqu'un en ajoutera."
          : saving > 0
            ? `Encore ${count(saving, 'choix', 'choix')} à enregistrer. Garde cette page ouverte.`
            : 'Tes choix sont enregistrés. Les photos ajoutées plus tard apparaîtront ici.'}
      </p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <Link href={`/albums/${albumId}`} className="button primary">
          Voir les photos
        </Link>
        {canUndo && (
          <button className="button" onClick={onUndo}>
            <Undo2 size={18} /> Revenir en arrière
          </button>
        )}
      </div>
    </div>
  );
}

function SortDeck({ album, photos }: { album: AlbumDetail; photos: Photo[] }) {
  const [deck] = useState(() => new Deck(photos));
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const reduceMotion = useReducedMotion() ?? false;
  const [step, setStep] = useState<Step>({ value: 1, animated: false, reduceMotion });
  const [returningId, setReturningId] = useState<string | null>(null);
  const [commenting, setCommenting] = useState(false);
  const { remove } = useTrash(album.id);
  const area = useRef<HTMLDivElement>(null);
  const choices = useRef(new Map<string, Vote>());

  const vote = useVote(album.id, (photoId) => {
    deck.putBack(photoId);
    refresh();
  });

  useEffect(() => {
    deck.sync(photos);
    refresh();
  }, [deck, photos]);

  const choose = (value: Vote, animated: boolean) => {
    const photo = deck.choose();
    if (!photo) return;
    choices.current.set(photo.id, value);
    setReturningId(null);
    setStep({ value, animated, reduceMotion });
    refresh();
    vote(photo.id, value);
  };

  const undo = (animated: boolean) => {
    const photo = deck.undo();
    if (!photo) return;
    setReturningId(photo.id);
    // La photo revient par le côté où elle est partie.
    setStep({ value: choices.current.get(photo.id) ?? 1, animated, reduceMotion });
    refresh();
    vote(photo.id, null);
  };

  const onKey = useRef<(event: KeyboardEvent) => void>(null);
  onKey.current = (event) => {
    if (commenting || event.metaKey || event.ctrlKey || event.altKey) return;
    const value = voteForKey(event);
    if (value !== null) choose(value, false);
    else if (event.key.toLowerCase() === 'z' && !event.repeat) undo(false);
    else return;
    event.preventDefault();
  };
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey.current?.(event);
    addEventListener('keydown', listen);
    return () => removeEventListener('keydown', listen);
  }, []);

  const { current } = deck;
  const { seen, total } = deck.progress;
  const upcoming = deck.next(2);

  // Un peu d'avance sur le réseau : les photos suivantes sont déjà là quand on arrive dessus.
  const ahead = deck.next(5).slice(2);
  const aheadKeys = ahead.map((photo) => photo.albumKey).join();
  useEffect(() => {
    for (const key of aheadKeys.split(',').filter(Boolean)) new Image().src = photoUrl(key);
  }, [aheadKeys]);

  return (
    <main className="sort">
      <div className="sort-progress">
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={seen}>
          <i style={{ transform: `scaleX(${total ? seen / total : 0})` }} />
        </div>
        <p className="soft small numbers">
          {seen} sur {total}
        </p>
        {current && (
          <button
            className="button plain danger small"
            disabled={remove.isPending}
            onClick={() => remove.mutate(current.id)}
          >
            <Trash2 size={16} /> Supprimer
          </button>
        )}
      </div>

      <div className="deck" ref={area}>
        <AnimatePresence initial={false} custom={step}>
          {(current ? [current, ...upcoming] : []).map((photo, depth) => (
            <Card
              key={photo.id}
              photo={photo}
              front={depth === 0}
              returning={photo.id === returningId}
              step={step}
              order={seen + depth}
              area={area}
              onDecide={(value) => choose(value, true)}
            />
          ))}
        </AnimatePresence>
        {!current && (
          <Done albumId={album.id} empty={total === 0} canUndo={deck.canUndo} onUndo={() => undo(true)} />
        )}
      </div>

      {current && (
        <>
          <div className="sort-actions">
            <button className="round" aria-label="Annuler" title="Annuler (Z)" disabled={!deck.canUndo} onClick={() => undo(true)}>
              <Undo2 size={20} />
            </button>
            <button className="round big" aria-label="Je n'aime pas" title="Je n'aime pas (←)" onClick={() => choose(-1, true)}>
              <ThumbsDown size={24} />
            </button>
            <button className="round big" aria-label="Neutre" title="Neutre (↓)" onClick={() => choose(0, true)}>
              <ArrowDown size={24} />
            </button>
            <button className="round big like" aria-label="J'aime" title="J'aime (→)" onClick={() => choose(1, true)}>
              <Heart size={24} />
            </button>
            <button className="round" aria-label="Ajouter un souvenir" title="Ajouter un souvenir" onClick={() => setCommenting(true)}>
              <MessageCircle size={20} />
            </button>
          </div>
          <p className="sort-keys soft small">← je n'aime pas, ↓ neutre, → j'aime, Z annuler</p>
          {commenting && (
            <PhotoComments albumId={album.id} photo={current} onClose={() => setCommenting(false)} />
          )}
        </>
      )}
    </main>
  );
}

export function Sort({ album }: { album: AlbumDetail }) {
  const photos = usePhotos(album.id);
  if (photos.isPending) return <Loading />;
  if (photos.isLoadingError) return <Failure error={photos.error} retry={() => void photos.refetch()} />;
  return <SortDeck album={album} photos={photos.data} />;
}
