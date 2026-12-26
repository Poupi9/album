import { CalendarClock, Heart, MessageCircle } from 'lucide-react';
import { type CSSProperties, memo, useMemo, useRef, useState } from 'react';
import { isUnplaced } from '../../shared/arrange.ts';
import { formatDay, groupByDay, withNoteDays } from '../../shared/days.ts';
import type { Comment, Photo } from '../../shared/types.ts';
import { photoUrl } from '../data.ts';
import { count, formatInstant } from '../format.ts';
import { isUncertain } from '../photoCache.ts';
import { Comments } from '../ui/comments.tsx';
import type { Side } from './dropTarget.ts';
import { useReorder } from './useReorder.ts';

const Tile = memo(function Tile({ photo, onOpen }: { photo: Photo; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      className="tile"
      data-photo={photo.id}
      style={{ '--ratio': photo.width / photo.height } as CSSProperties}
      aria-label={isUnplaced(photo) ? 'Photo sans date' : `Photo du ${formatInstant(photo.sortAt)}`}
      onClick={() => onOpen(photo.id)}
    >
      <img src={photoUrl(photo.thumbKey)} alt="" loading="lazy" decoding="async" draggable={false} />
      <span className="tile-marks">
        {isUncertain(photo) && <CalendarClock size={16} aria-label="Date à vérifier" />}
        {photo.commentCount > 0 && <MessageCircle size={16} aria-label="Commentée" />}
        {photo.myVote === 1 && <Heart size={16} fill="currentColor" aria-label="Tu aimes" />}
      </span>
    </button>
  );
});

function DaySection({
  albumId,
  day,
  photos,
  notes,
  onOpen,
}: {
  albumId: string;
  day: string;
  photos: Photo[];
  notes: Comment[];
  onOpen: (id: string) => void;
}) {
  const [writing, setWriting] = useState(false);
  return (
    <section className="day" data-day={day}>
      <header>
        <h2>{formatDay(day)}</h2>
        <span className="soft small numbers">
          {photos.length > 0 && count(photos.length, 'photo')}
        </span>
        <button className="button plain small" aria-expanded={writing} onClick={() => setWriting(!writing)}>
          {writing ? 'Fermer' : 'Ajouter un souvenir'}
        </button>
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
          <Tile key={photo.id} photo={photo} onOpen={onOpen} />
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
  onOpen,
  onDrop,
}: {
  albumId: string;
  photos: Photo[];
  notes: Comment[];
  movable: boolean;
  onOpen: (id: string) => void;
  onDrop: (photoId: string, anchorId: string, side: Side) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useReorder(root, { enabled: movable, onDrop });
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
    <div ref={root}>
      {days.map(({ day, photos: dayPhotos }) => (
        <DaySection
          key={day}
          albumId={albumId}
          day={day}
          photos={dayPhotos}
          notes={notesByDay.get(day) ?? NO_NOTES}
          onOpen={onOpen}
        />
      ))}
      {unplaced.length > 0 && (
        <section className="day" id="sans-date">
          <header>
            <h2>Sans date</h2>
            <span className="soft small numbers">{count(unplaced.length, 'photo')}</span>
          </header>
          <p className="soft small unplaced-help">
            Glisse une photo dans la bonne journée, ou ouvre-la pour choisir sa date.
          </p>
          <div className="day-photos">
            {unplaced.map((photo) => (
              <Tile key={photo.id} photo={photo} onOpen={onOpen} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
});
