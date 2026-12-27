/** Le lien d'invitation contenu dans une adresse de retour, ou null. */
export const inviteTokenOf = (path: string): string | null =>
  /^\/invitation\/([0-9a-f]{32})$/.exec(path)?.[1] ?? null;

/** Où aller après la connexion. N'accepte qu'une page de ce site. */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/(?![/\\])/.test(next) ? next : '/';
}

export const inviteLink = (token: string, origin: string): string => `${origin}/invitation/${token}`;

export const inviteMessage = (invite: { title: string; token: string; origin: string }): string =>
  `Rejoins l'album « ${invite.title} » pour y ajouter tes photos :\n${inviteLink(invite.token, invite.origin)}`;
