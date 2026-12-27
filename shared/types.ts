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

export interface AlbumDetail extends Omit<AlbumSummary, 'coverKey'> {
  inviteCode: string;
  /** Dans le lien d'invitation : fait entrer sans code ni mot de passe. */
  inviteToken: string;
  members: Member[];
  /** Choisie par le groupe. null : la photo la plus aimée. */
  coverPhotoId: string | null;
}

/** Ce que voit une personne qui ouvre un lien d'invitation. */
export interface Invitation {
  title: string;
  theme: Theme;
  from: string;
}

export type DateSource = 'exif' | 'filename' | 'file' | 'manual';
export type Vote = -1 | 0 | 1;

/** Ce que le navigateur envoie avec les deux images. */
export interface PhotoMeta {
  fileName: string;
  /** SHA-256 du fichier d'origine : reconnaît un envoi déjà fait. */
  contentHash: string;
  /** Empreinte visuelle : reconnaît les quasi-doublons. */
  phash: string;
  takenAt: number;
  takenAtSource: Exclude<DateSource, 'manual'>;
  lat?: number;
  lng?: number;
  width: number;
  height: number;
}

export interface Photo {
  id: string;
  uploaderId: string;
  fileName: string;
  /** Heure locale de la prise de vue, écrite comme si elle était en UTC. */
  takenAt: number;
  takenAtSource: DateSource;
  sortAt: number;
  /** 1 : le jour a été choisi par l'IA, à vérifier. */
  aiPlaced: 0 | 1;
  /** 1 : restaurée après avoir été prise pour un doublon. */
  keptApart: 0 | 1;
  lat: number | null;
  lng: number | null;
  width: number;
  height: number;
  albumKey: string;
  thumbKey: string;
  phash: string;
  likes: number;
  dislikes: number;
  commentCount: number;
  /** null : la personne connectée n'a pas encore vu cette photo. */
  myVote: Vote | null;
}

export interface TrashedPhoto {
  id: string;
  fileName: string;
  thumbKey: string;
  deletedAt: number;
  deletedByName: string | null;
  /** 1 : supprimée comme doublon d'une photo gardée. */
  duplicate: 0 | 1;
}

export interface Comment {
  id: string;
  userId: string;
  userName: string;
  text: string;
  /** Renseigné pour un souvenir de journée, null pour un commentaire de photo. */
  day: string | null;
  createdAt: number;
  /** Nombre de photos qui portent ce même souvenir. */
  photoCount: number;
}
