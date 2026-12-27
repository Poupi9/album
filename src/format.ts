const inUtc = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: 'UTC' });

const longDate = inUtc({ day: 'numeric', month: 'long', year: 'numeric' });
const fullDate = inUtc({ dateStyle: 'full' });
const clock = inUtc({ hour: '2-digit', minute: '2-digit' });
const integer = new Intl.NumberFormat('fr-FR');
const plural = new Intl.PluralRules('fr-FR');

/** « 12 – 20 juillet 2026 ». Une seule date si le voyage n'a pas de fin. */
export function formatDateRange(start: string | null, end: string | null): string {
  const from = start ?? end;
  if (!from) return '';
  return longDate.formatRange(new Date(from), new Date(end ?? from));
}

export const formatClock = (ms: number): string => clock.format(ms);

export const formatInstant = (ms: number): string => `${fullDate.format(ms)} à ${clock.format(ms)}`;

export const formatNumber = (n: number): string => integer.format(n);

/** Accorde le mot : « 1 photo », « 2 photos ». */
export function count(n: number, singular: string, many = `${singular}s`): string {
  return `${integer.format(n)} ${plural.select(n) === 'one' ? singular : many}`;
}

/** Valeur d'un champ « datetime-local », et retour. */
export const toDateInput = (ms: number): string => new Date(ms).toISOString().slice(0, 16);

export function fromDateInput(value: string): number | null {
  const time = Date.parse(`${value}Z`);
  return Number.isNaN(time) ? null : time;
}

const list = new Intl.ListFormat('fr-FR');

/** « Aimée par Papa, Léa et toi ». Mon choix vient de l'écran, pas du serveur : il est à jour. */
export function likedBy(
  userIds: string[],
  members: { id: string; name: string }[],
  myId: string,
  iLike: boolean,
): string {
  const names = userIds.flatMap((id) => {
    const member = id !== myId && members.find((other) => other.id === id);
    return member ? [member.name] : [];
  });
  if (iLike) names.push('toi');
  return names.length > 0 ? `Aimée par ${list.format(names)}` : '';
}

/** Le titre de l'onglet du navigateur. */
export const pageTitle = (albumTitle?: string): string => (albumTitle ? `${albumTitle} – Album` : 'Album');
