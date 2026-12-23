/** Où aller après la connexion. N'accepte qu'une page de ce site. */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/(?![/\\])/.test(next) ? next : '/';
}

export const inviteLink = (code: string, origin: string): string => `${origin}/rejoindre/${code}`;

export function inviteMessage(invite: {
  title: string;
  code: string;
  password?: string;
  origin: string;
}): string {
  const lines = [
    `Rejoins l'album « ${invite.title} » pour y ajouter tes photos :`,
    inviteLink(invite.code, invite.origin),
  ];
  if (invite.password) lines.push(`Mot de passe de l'album : ${invite.password}`);
  return lines.join('\n');
}
