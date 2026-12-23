const busy = new Set<string>();
const warn = (event: BeforeUnloadEvent) => event.preventDefault();

/** Demande confirmation avant de fermer la page tant qu'un envoi est en cours. */
export function guardLeaving(what: string, isBusy: boolean): void {
  if (isBusy) busy.add(what);
  else busy.delete(what);
  if (busy.size > 0) addEventListener('beforeunload', warn);
  else removeEventListener('beforeunload', warn);
}
