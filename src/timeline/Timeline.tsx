import { CalendarClock, Check, Heart, MessageCircle, MessageCirclePlus, X } from 'lucide-react';
import { type CSSProperties, memo, type MouseEvent, useMemo, useRef, useState } from 'react';
import { isUnplaced } from '../../shared/arrange.ts';
import { formatDay, groupByDay, withNoteDays } from '../../shared/days.ts';
import type { Comment, Photo } from '../../shared/types.ts';
import { photoUrl } from '../data.ts';
import { count, formatInstant } from '../format.ts';
import { isUncertain } from '../photoCache.ts';
import { Comments } from '../ui/comments.tsx';
import type { Side } from './dropTarget.ts';
import { type Selection, selectRange } from './selection.ts';
import { useReorder } from './useReorder.ts';

type OnTap = (id: string, event: MouseEvent) => void;

const Tile = memo(function Tile({
  photo,
  selected,
  onTap,
}: {
  photo: Photo;
  /** undefined : on ne choisit pas de photos. */
  selected: boolean | undefined;
  onTap: OnTap;
}) {
  return (
    <button
      type="button"
      className="tile"
      data-photo={photo.id}
      style={{ '--ratio': photo.width / photo.height } as CSSProperties}
      aria-label={isUnplaced(photo) ? 'Photo sans date' : `Photo du ${formatInstant(photo.sortAt)}`}
      aria-pressed={selected}
      onClick={(event) => onTap(photo.id, event)}
    >
      <img src={photoUrl(photo.thumbKey)} alt="" loading="lazy" decoding="async" draggable={false} />
      {selected !== undefined && (
        <span className="tile-check">{selected && <Check size={16} strokeWidth={3} />}</span>
      )}
      <span className="tile-marks">
        {isUncertain(photo) && <CalendarClock size={16} aria-label="Date à vérifier" />}
        {photo.commentCount > 0 && <MessageCircle size={16} aria-label="Commentée" />}
        {photo.myVote === 1 && <Heart size={16} fill="currentColor" aria-label="Tu aimes" />}
      </span>
    </button>
  );
});

/** Pendant le choix : prend ou laisse toute la section d'un coup. */
function SelectAll({
  photos,
  selection,
  onSelect,
}: {
  photos: Photo[];
  selection: Selection;
  onSelect: (selection: Selection) => void;
}) {
  if (photos.length === 0) return null;
  const ids = photos.map((photo) => photo.id);
  const all = ids.every((id) => selection.has(id));
  return (
    <button
      className="button plain small"
      onClick={() => onSelect(selectRange(ids, selection, ids[0]!, ids.at(-1)!, !all))}
    >
      {all ? 'Tout retirer' : 'Tout choisir'}
    </button>
  );
}

function DaySection({
  albumId,
  day,
  photos,
  notes,
  selection,
  onSelect,
  onTap,
}: {
  albumId: string;
  day: string;
  photos: Photo[];
  notes: Comment[];
  selection: Selection | null;
  onSelect: (selection: Selection) => void;
  onTap: OnTap;
}) {
  const [writing, setWriting] = useState(false);
  return (
    <section className="day" data-day={day}>
      <header>
        <h2>{formatDay(day)}</h2>
        <span className="soft small numbers">
          {photos.length > 0 && count(photos.length, 'photo')}
        </span>
        {selection ? (
          <SelectAll photos={photos} selection={selection} onSelect={onSelect} />
        ) : (
          <button className="button plain small" aria-expanded={writing} onClick={() => setWriting(!writing)}>
            {writing ? <X size={18} /> : <MessageCirclePlus size={18} />}
            <span>{writing ? 'Fermer' : 'Ajouter un souvenir'}</span>
          </button>
        )}
      </header>
      {(writing || notes.length > 0) && (
        <div className="day-notes">
          <Comments
            albumId={albumId}
            target={{ day }}
            comments={notes}
            writing={writing}
            onSent={() => setWriting(false)}
          />
        </div>
      )}
      <div className="day-photos">
        {photos.map((photo) => (
          <Tile key={photo.id} photo={photo} selected={selection?.has(photo.id)} onTap={onTap} />
        ))}
      </div>
    </section>
  );
}

const NO_NOTES: Comment[] = [];

export const Timeline = memo(function Timeline({
  albumId,
  photos,
  notes,
  movable,
  selection,
  onSelect,
  onTap,
  onDrop,
}: {
  albumId: string;
  photos: Photo[];
  notes: Comment[];
  movable: boolean;
  selection: Selection | null;
  onSelect: (selection: Selection) => void;
  onTap: OnTap;
  onDrop: (ids: string[], anchorId: string, side: Side) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const order = useMemo(() => photos.map((photo) => photo.id), [photos]);
  useReorder(root, { enabled: movable, order, selection, onSelect, onDrop });
  const notesByDay = useMemo(() => {
    const byDay = new Map<string | null, Comment[]>();
    for (const note of notes) byDay.set(note.day, [...(byDay.get(note.day) ?? []), note]);
    return byDay;
  }, [notes]);
  const days = useMemo(
    () =>
      withNoteDays(
        groupByDay(photos.filter((photo) => !isUnplaced(photo))),
        notes.flatMap(({ day }) => day ?? []),
      ),
    [photos, notes],
  );
  const unplaced = useMemo(() => photos.filter(isUnplaced), [photos]);
  return (
    <div ref={root} data-selecting={selection ? '' : undefined}>
      {days.map(({ day, photos: dayPhotos }) => (
        <DaySection
          key={day}
          albumId={albumId}
          day={day}
          photos={dayPhotos}
          notes={notesByDay.get(day) ?? NO_NOTES}
          selection={selection}
          onSelect={onSelect}
          onTap={onTap}
        />
      ))}
      {unplaced.length > 0 && (
        <section className="day" id="sans-date">
          <header>
            <h2>Sans date</h2>
            <span className="soft small numbers">{count(unplaced.length, 'photo')}</span>
            {selection && <SelectAll photos={unplaced} selection={selection} onSelect={onSelect} />}
          </header>
          <p className="soft small unplaced-help">
            Touche « Sélectionner » en haut, choisis les photos d'un même jour, puis « Déplacer » pour les
            ranger dans leur journée.
          </p>
          <div className="day-photos">
            {unplaced.map((photo) => (
              <Tile key={photo.id} photo={photo} selected={selection?.has(photo.id)} onTap={onTap} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
});
