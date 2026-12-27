import {
  MutationCache,
  QueryCache,
  QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import type { Slot } from '../shared/order.ts';
import type {
  AlbumDetail,
  AlbumSummary,
  Comment,
  Invitation,
  Photo,
  TrashedPhoto,
  User,
  Vote,
} from '../shared/types.ts';
import { api, ApiError } from './api.ts';
import { count } from './format.ts';
import { guardLeaving } from './leaveGuard.ts';
import { applyMove, applyVote } from './photoCache.ts';
import { VoteOutbox } from './votes.ts';

const canRetry = (failures: number, error: Error) =>
  error instanceof ApiError && error.retryable && failures < 2;

/** Session expirée : l'application revient d'elle-même à l'écran de connexion. */
const onError = (error: Error) => {
  if (error instanceof ApiError && error.status === 401) queryClient.setQueryData(['me'], null);
};

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    // « always » : hors ligne, on veut une erreur visible, pas une attente muette.
    queries: { staleTime: 2 * 60_000, retry: canRetry, networkMode: 'always' },
    mutations: { retry: canRetry, retryDelay: 600, networkMode: 'always' },
  },
});

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'Une erreur est survenue.';

let imageBase = '/img';
export const photoUrl = (key: string): string => `${imageBase}/${key}`;

const keys = {
  me: ['me'] as const,
  albums: ['albums'] as const,
  album: (id: string) => ['album', id] as const,
  photos: (id: string) => ['photos', id] as const,
  comments: (photoId: string) => ['comments', photoId] as const,
  dayComments: (id: string) => ['day-comments', id] as const,
  trash: (id: string) => ['trash', id] as const,
  likes: (photoId: string) => ['likes', photoId] as const,
  invitation: (token: string) => ['invitation', token] as const,
};

/** data vaut null quand personne n'est connecté. */
export const useMe = () =>
  useQuery({
    queryKey: keys.me,
    staleTime: Infinity,
    queryFn: async (): Promise<User | null> => {
      try {
        const me = await api.get<{ user: User; imageBaseUrl: string }>('/auth/me');
        imageBase = me.imageBaseUrl;
        return me.user;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
  });

export async function signedIn(): Promise<void> {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
  await queryClient.refetchQueries({ queryKey: keys.me });
}

export async function signOut(): Promise<void> {
  try {
    await api.post('/auth/logout');
    // Recharge la page : rien ne reste en mémoire du compte quitté.
    location.assign('/connexion');
  } catch (error) {
    toast.error("La déconnexion n'a pas marché", { description: messageOf(error) });
  }
}

export const useAlbums = () =>
  useQuery({
    queryKey: keys.albums,
    queryFn: async () => (await api.get<{ albums: AlbumSummary[] }>('/albums')).albums,
  });

/** Qui invite, et dans quel album. Marche sans compte. */
export const useInvitation = (token: string | null) =>
  useQuery({
    queryKey: keys.invitation(token ?? ''),
    enabled: token !== null,
    queryFn: async () => (await api.get<{ invitation: Invitation }>(`/invitations/${token}`)).invitation,
  });

/** Entre dans l'album du lien et donne son identifiant. */
export async function acceptInvitation(token: string): Promise<string> {
  const { albumId } = await api.post<{ albumId: string }>(`/invitations/${token}/join`);
  await queryClient.invalidateQueries({ queryKey: keys.albums });
  return albumId;
}

export const useAlbum = (id: string) =>
  useQuery({
    queryKey: keys.album(id),
    queryFn: async () => (await api.get<{ album: AlbumDetail }>(`/albums/${id}`)).album,
  });

const photosQuery = (albumId: string) =>
  queryOptions({
    queryKey: keys.photos(albumId),
    queryFn: async () => {
      const { outbox } = albumVotes(albumId);
      const since = outbox.now;
      const all: Photo[] = [];
      let cursor: string | null = '';
      while (cursor !== null) {
        const page: { photos: Photo[]; nextCursor: string | null } = await api.get(
          `/albums/${albumId}/photos${cursor && `?cursor=${cursor}`}`,
        );
        all.push(...page.photos);
        cursor = page.nextCursor;
      }
      return outbox.apply(all, since);
    },
  });

export const usePhotos = (albumId: string) => useQuery(photosQuery(albumId));

/** La liste à jour, relue au serveur. */
export const fetchPhotos = (albumId: string): Promise<Photo[]> =>
  queryClient.fetchQuery({ ...photosQuery(albumId), staleTime: 0 });

/** Montre les photos qui viennent d'arriver, sans recalculer les compteurs. */
export async function refreshPhotos(albumId: string): Promise<void> {
  markCountsStale(albumId);
  await queryClient.invalidateQueries({ queryKey: keys.photos(albumId) });
}

export async function refreshAlbum(albumId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.photos(albumId) }),
    queryClient.invalidateQueries({ queryKey: keys.album(albumId) }),
    queryClient.invalidateQueries({ queryKey: keys.albums }),
  ]);
}

/**
 * Les compteurs seront relus à la prochaine visite, pas tout de suite : les
 * recalculer à chaque vote relirait toutes les photos de l'album, et l'offre
 * gratuite de la base limite les lectures par jour.
 */
function markCountsStale(albumId: string): void {
  void queryClient.invalidateQueries({ queryKey: keys.album(albumId), refetchType: 'none' });
  void queryClient.invalidateQueries({ queryKey: keys.albums, refetchType: 'none' });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function sendVote(photoId: string, value: Vote | null): Promise<void> {
  for (let failures = 0; ; failures++) {
    try {
      await api.put(`/photos/${photoId}/vote`, { value });
      return;
    } catch (error) {
      if (!canRetry(failures, error as Error)) throw error;
      await wait(600);
    }
  }
}

interface AlbumVotes {
  outbox: VoteOutbox;
  /** Prévenus quand un choix n'a pas pu être enregistré. */
  lostListeners: Set<(photoId: string) => void>;
}

const votesByAlbum = new Map<string, AlbumVotes>();

function albumVotes(albumId: string): AlbumVotes {
  const known = votesByAlbum.get(albumId);
  if (known) return known;
  const change = (update: (photos: Photo[]) => Photo[]) =>
    queryClient.setQueryData<Photo[]>(keys.photos(albumId), (photos) => photos && update(photos));
  const lostListeners = new Set<(photoId: string) => void>();
  const outbox = new VoteOutbox(sendVote, (photoId, saved, error) => {
    onError(error as Error);
    if (error instanceof ApiError && error.status === 404) {
      // Supprimée par la personne qui l'a envoyée : elle n'a plus à être triée.
      change((photos) => photos.filter((photo) => photo.id !== photoId));
      toast("Cette photo vient d'être supprimée", { id: 'vote' });
      return;
    }
    change((photos) => applyVote(photos, photoId, saved));
    lostListeners.forEach((listener) => listener(photoId));
    toast.error("Ton choix n'a pas été enregistré", { id: 'vote', description: messageOf(error) });
  });
  outbox.subscribe(() => {
    guardLeaving(`votes-${albumId}`, outbox.pending > 0);
    if (outbox.pending === 0) markCountsStale(albumId);
  });
  const created = { outbox, lostListeners };
  votesByAlbum.set(albumId, created);
  return created;
}

/** Donne une fonction pour voter. `onLost` : le choix n'a pas pu être enregistré. */
export function useVote(albumId: string, onLost?: (photoId: string) => void) {
  const latest = useRef(onLost);
  latest.current = onLost;
  useEffect(() => {
    const { lostListeners } = albumVotes(albumId);
    const listener = (photoId: string) => latest.current?.(photoId);
    lostListeners.add(listener);
    return () => void lostListeners.delete(listener);
  }, [albumId]);
  return useCallback(
    (photoId: string, value: Vote | null) => {
      const photos = queryClient.getQueryData<Photo[]>(keys.photos(albumId));
      const shown = photos?.find((photo) => photo.id === photoId)?.myVote ?? null;
      albumVotes(albumId).outbox.set(photoId, value, shown);
      queryClient.setQueryData<Photo[]>(keys.photos(albumId), (list) =>
        list && applyVote(list, photoId, value),
      );
    },
    [albumId],
  );
}

/** Nombre de choix pas encore enregistrés. */
export function usePendingVotes(albumId: string): number {
  const { outbox } = albumVotes(albumId);
  return useSyncExternalStore(outbox.subscribe, () => outbox.pending);
}

/** Change la date d'une photo. */
export function useMove(albumId: string) {
  return useMutation({
    mutationFn: ({ photoId, at }: { photoId: string; at: number }) =>
      api.post<{ changed: Slot[] }>(`/photos/${photoId}/move`, { at }),
    onSuccess: ({ changed }, { photoId }) => showMove(albumId, [photoId], changed),
    onError: (error) => moveFailed(albumId, error, 1),
  });
}

/** Pose une ou plusieurs photos à côté d'une autre. */
export function useMoveTogether(albumId: string) {
  return useMutation({
    mutationFn: (move: { ids: string[]; anchorId: string; side: 'before' | 'after' }) =>
      api.post<{ changed: Slot[] }>(`/albums/${albumId}/photos/move`, move),
    onSuccess: ({ changed }, { ids }) => showMove(albumId, ids, changed),
    onError: (error, { ids }) => moveFailed(albumId, error, ids.length),
  });
}

/** Range des photos dans une journée. Renvoie combien ont bougé. */
export async function moveToDay(albumId: string, ids: string[], day: string): Promise<number> {
  const { changed } = await api.post<{ changed: Slot[] }>(`/albums/${albumId}/photos/move`, { ids, day });
  const asked = new Set(ids);
  const moved = changed.flatMap(({ id }) => (asked.has(id) ? [id] : []));
  showMove(albumId, moved, changed);
  return moved.length;
}

function moveFailed(albumId: string, error: unknown, howMany: number): void {
  toast.error(howMany > 1 ? "Les photos n'ont pas été déplacées" : "La photo n'a pas été déplacée", {
    description: messageOf(error),
  });
  void queryClient.invalidateQueries({ queryKey: keys.photos(albumId) });
}

/** Affiche tout de suite un déplacement, avant la réponse du serveur. */
export const showMove = (albumId: string, ids: string[], changed: Slot[]): void => {
  queryClient.setQueryData<Photo[]>(keys.photos(albumId), (photos) =>
    photos && applyMove(photos, ids, changed),
  );
};

/** Écrit un même souvenir sur plusieurs photos. */
export async function commentPhotos(albumId: string, ids: string[], text: string): Promise<void> {
  await api.post(`/albums/${albumId}/photo-comments`, { ids, text });
  toast(`Souvenir ajouté à ${count(ids.length, 'photo')}`);
  await refreshComments(albumId);
}

/** Un souvenir partagé touche plusieurs photos : leurs listes et leurs pastilles. */
async function refreshComments(albumId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['comments'] }),
    queryClient.invalidateQueries({ queryKey: keys.photos(albumId) }),
  ]);
}

/** Les photos supprimées que la personne connectée peut restaurer. */
export const useTrashed = (albumId: string) =>
  useQuery({
    queryKey: keys.trash(albumId),
    queryFn: async () => (await api.get<{ photos: TrashedPhoto[] }>(`/albums/${albumId}/photos/trash`)).photos,
  });

export const refreshTrash = (albumId: string): Promise<void> =>
  queryClient.invalidateQueries({ queryKey: keys.trash(albumId) });

export async function updateAlbum(albumId: string, changes: Record<string, unknown>): Promise<void> {
  const { album } = await api.patch<{ album: AlbumDetail }>(`/albums/${albumId}`, changes);
  queryClient.setQueryData(keys.album(albumId), album);
  await queryClient.invalidateQueries({ queryKey: keys.albums });
}

/** null : revenir à la photo la plus aimée. */
export async function chooseCover(albumId: string, photoId: string | null): Promise<void> {
  try {
    await api.put(`/albums/${albumId}/cover`, { photoId });
    queryClient.setQueryData<AlbumDetail>(keys.album(albumId), (album) =>
      album && { ...album, coverPhotoId: photoId },
    );
    await queryClient.invalidateQueries({ queryKey: keys.albums });
    toast(photoId ? "C'est la nouvelle couverture de l'album" : 'La couverture redevient la photo la plus aimée');
  } catch (error) {
    toast.error("La couverture n'a pas changé", { description: messageOf(error) });
  }
}

export async function deleteAlbum(albumId: string): Promise<void> {
  await api.del(`/albums/${albumId}`);
  await queryClient.invalidateQueries({ queryKey: keys.albums });
}

export function useTrash(albumId: string) {
  const client = useQueryClient();
  const restore = async (photoId: string) => {
    try {
      await api.post(`/photos/${photoId}/restore`);
      await refreshAlbum(albumId);
      await client.invalidateQueries({ queryKey: keys.trash(albumId) });
    } catch (error) {
      toast.error("La photo n'est pas revenue", { description: messageOf(error) });
    }
  };
  const remove = useMutation({
    mutationFn: (photoId: string) => api.del(`/photos/${photoId}`),
    onSuccess: async (_, photoId) => {
      client.setQueryData<Photo[]>(keys.photos(albumId), (photos) =>
        photos?.filter((photo) => photo.id !== photoId),
      );
      markCountsStale(albumId);
      await client.invalidateQueries({ queryKey: keys.trash(albumId) });
      toast('Photo mise à la corbeille', {
        description: "Tu peux la restaurer pendant 30 jours, dans l'onglet Groupe.",
        action: { label: 'Annuler', onClick: () => void restore(photoId) },
      });
    },
    onError: (error) => toast.error("La photo n'a pas été supprimée", { description: messageOf(error) }),
  });
  return { remove, restore };
}

/** Les personnes qui aiment une photo. `others` : combien, sans compter la mienne. */
export const useLikes = (photoId: string, others: number) =>
  useQuery({
    queryKey: [...keys.likes(photoId), others],
    enabled: others > 0,
    queryFn: async () => (await api.get<{ userIds: string[] }>(`/photos/${photoId}/likes`)).userIds,
  });

/** Commentaires d'une photo, ou de toutes les journées de l'album. */
export const useComments = (target: { photoId: string } | { albumId: string }) => {
  const onPhoto = 'photoId' in target;
  const path = onPhoto ? `/photos/${target.photoId}/comments` : `/albums/${target.albumId}/day-comments`;
  return useQuery({
    queryKey: onPhoto ? keys.comments(target.photoId) : keys.dayComments(target.albumId),
    queryFn: async () => (await api.get<{ comments: Comment[] }>(path)).comments,
  });
};

export function useCommentActions(albumId: string, target: { photoId: string } | { day: string }) {
  const client = useQueryClient();
  const onPhoto = 'photoId' in target;
  const listKey = onPhoto ? keys.comments(target.photoId) : keys.dayComments(albumId);
  const refresh = (difference: 1 | -1) => {
    if (onPhoto) {
      client.setQueryData<Photo[]>(keys.photos(albumId), (photos) =>
        photos?.map((photo) =>
          photo.id === target.photoId
            ? { ...photo, commentCount: photo.commentCount + difference }
            : photo,
        ),
      );
    }
    return client.invalidateQueries({ queryKey: listKey });
  };
  const add = useMutation({
    mutationFn: (text: string) =>
      onPhoto
        ? api.post(`/photos/${target.photoId}/comments`, { text })
        : api.post(`/albums/${albumId}/day-comments`, { day: target.day, text }),
    // Un nouvel essai pourrait publier deux fois le même souvenir.
    retry: false,
    onSuccess: () => refresh(1),
    onError: (error) => toast.error("Ton souvenir n'a pas été envoyé", { description: messageOf(error) }),
  });
  const remove = useMutation({
    mutationFn: ({ id }: Comment) => api.del(`/comments/${id}`),
    onSuccess: (_, { photoCount }) => (photoCount > 1 ? refreshComments(albumId) : refresh(-1)),
    onError: (error) => toast.error("Le souvenir n'a pas été supprimé", { description: messageOf(error) }),
  });
  return { add, remove };
}
