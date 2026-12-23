export const THEMES = ['montagne', 'mer', 'ville', 'campagne', 'neige', 'desert'] as const;
export type Theme = (typeof THEMES)[number];

export type Role = 'creator' | 'member';

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface AlbumSummary {
  id: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  theme: Theme;
  role: Role;
  memberCount: number;
  photoCount: number;
  /** Nombre de photos sur lesquelles la personne connectée a déjà donné un avis. */
  seenCount: number;
  coverKey: string | null;
}

export interface Member {
  id: string;
  name: string;
  role: Role;
  photoCount: number;
  seenCount: number;
}

export interface AlbumDetail extends AlbumSummary {
  inviteCode: string;
  members: Member[];
}
