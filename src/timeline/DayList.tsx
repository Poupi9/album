import { formatDay, sampleOf } from '../../shared/days.ts';
import type { Photo } from '../../shared/types.ts';
import { photoUrl } from '../data.ts';
import { count } from '../format.ts';

export interface Day {
  day: string;
  photos: Photo[];
}

/** Les journées du voyage, reconnaissables à quelques photos. */
export function DayList({ days, onPick }: { days: Day[]; onPick: (day: string) => void }) {
  return (
    <ul className="day-list">
      {days.map(({ day, photos }) => (
        <li key={day}>
          <button type="button" onClick={() => onPick(day)}>
            <span>
              <strong>{formatDay(day)}</strong>
              <small className="soft numbers">{count(photos.length, 'photo')}</small>
            </span>
            {sampleOf(photos, 3).map((photo) => (
              <img key={photo.id} src={photoUrl(photo.thumbKey)} alt="" loading="lazy" />
            ))}
          </button>
        </li>
      ))}
    </ul>
  );
}
