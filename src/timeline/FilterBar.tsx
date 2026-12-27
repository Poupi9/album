import type { Photo } from '../../shared/types.ts';
import { formatNumber } from '../format.ts';
import { type Filter, filterPhotos } from './filters.ts';

const CHOICES: { filter: Filter; label: string }[] = [
  { filter: 'all', label: 'Toutes' },
  { filter: 'liked', label: 'Préférées du groupe' },
  { filter: 'mine', label: 'Mes photos' },
  { filter: 'commented', label: 'Avec un souvenir' },
];

/** Un filtre sans aucune photo n'est pas proposé. */
export function FilterBar({
  photos,
  userId,
  value,
  onChange,
}: {
  photos: Photo[];
  userId: string;
  value: Filter;
  onChange: (filter: Filter) => void;
}) {
  const choices = CHOICES.map((choice) => ({
    ...choice,
    howMany: filterPhotos(photos, choice.filter, userId).length,
  })).filter(({ filter, howMany }) => howMany > 0 || filter === value);
  return (
    <div className="filters" role="group" aria-label="Filtrer les photos">
      {choices.map(({ filter, label, howMany }) => (
        <button
          key={filter}
          type="button"
          className="button"
          aria-pressed={filter === value}
          onClick={() => onChange(filter)}
        >
          {label} <span className="numbers">{formatNumber(howMany)}</span>
        </button>
      ))}
    </div>
  );
}
