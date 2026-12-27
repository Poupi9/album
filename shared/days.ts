// Partout dans l'application, une date de photo est l'heure lue sur place,
// écrite comme si elle était en UTC. On la lit donc toujours en UTC.

const DAY_MS = 86_400_000;

export const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Première et dernière milliseconde de la journée. */
export function dayBounds(day: string): [number, number] {
  const start = Date.parse(`${day}T00:00:00Z`);
  return [start, start + DAY_MS - 1];
}

/** Les photos doivent déjà être dans l'ordre. */
export function groupByDay<T extends { sortAt: number }>(photos: T[]): { day: string; photos: T[] }[] {
  const groups: { day: string; photos: T[] }[] = [];
  for (const photo of photos) {
    const day = dayOf(photo.sortAt);
    const last = groups.at(-1);
    if (last?.day === day) last.photos.push(photo);
    else groups.push({ day, photos: [photo] });
  }
  return groups;
}

/** Quelques éléments répartis du premier au dernier. */
export function sampleOf<T>(items: T[], howMany: number): T[] {
  if (items.length <= howMany) return items;
  const step = (items.length - 1) / (howMany - 1);
  return Array.from({ length: howMany }, (_, i) => items[Math.round(i * step)]!);
}

/** Ajoute les journées qui n'ont plus de photo mais où quelqu'un a écrit un souvenir. */
export function withNoteDays<T>(
  days: { day: string; photos: T[] }[],
  noteDays: Iterable<string>,
): { day: string; photos: T[] }[] {
  const missing = new Set(noteDays);
  for (const { day } of days) missing.delete(day);
  if (missing.size === 0) return days;
  return [...days, ...[...missing].map((day) => ({ day, photos: [] }))].sort((a, b) =>
    a.day < b.day ? -1 : 1,
  );
}

const dayFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: 'UTC' });

export const formatDay = (day: string): string => dayFormat.format(dayBounds(day)[0]);
