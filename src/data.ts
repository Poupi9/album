import {
  MutationCache,
  QueryCache,
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Slot } from '../shared/order.ts';
import type {
  AlbumDetail,
  AlbumSummary,
  Comment,
  Photo,
  TrashedPhoto,
  User,
  Vote,
} from '../shared/types.ts';
import { api, ApiError } from './api.ts';
import { applyMove, applyVote } from './photoCache.ts';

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

export const useAlbum = (id: string) =>
  useQuery({
    queryKey: keys.album(id),
    queryFn: async () => (await api.get<{ album: AlbumDetail }>(`/albums/${id}`)).album,
  });

export const usePhotos = (albumId: string) =>
  useQuery({
    queryKey: keys.photos(albumId),
    queryFn: async () => {
      const all: Photo[] = [];
      let cursor: string | null = '';
      while (cursor !== null) {
        const page: { photos: Photo[]; nextCursor: string | null } = await api.get(
          `/albums/${albumId}/photos${cursor && `?cursor=${cursor}`}`,
        );
        all.push(...page.photos);
        cursor = page.nextCursor;
      }
      return all;
    },
  });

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

export function useVote(albumId: string, onLost?: (photoId: string) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ photoId, value }: { photoId: string; value: Vote | null }) =>
      api.put(`/photos/${photoId}/vote`, { value }),
    // Les votes sur une même photo partent dans l'ordre où ils ont été faits.
    scope: { id: `votes-${albumId}` },
    onMutate: async ({ photoId, value }) => {
      await client.cancelQueries({ queryKey: keys.photos(albumId) });
      const before = client
        .getQueryData<Photo[]>(keys.photos(albumId))
        ?.find((photo) => photo.id === photoId)?.myVote;
      client.setQueryData<Photo[]>(keys.photos(albumId), (photos) =>
        photos && applyVote(photos, photoId, value),
      );
      return { before: before ?? null };
    },
    onError: (error, { photoId }, context) => {
      client.setQueryData<Photo[]>(keys.photos(albumId), (photos) =>
        photos && applyVote(photos, photoId, context?.before ?? null),
      );
      onLost?.(photoId);
      toast.error("Ton choix n'a pas été enregistré", { id: 'vote', description: messageOf(error) });
    },
    onSuccess: () => markCountsStale(albumId),
  });
}

export type Move = { photoId: string } & (
  | { anchorId: string; side: 'before' | 'after' }
  | { at: number }
);

export function useMove(albumId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ photoId, ...target }: Move) =>
      api.post<{ changed: Slot[] }>(`/photos/${photoId}/move`, target),
    onSuccess: ({ changed }, { photoId }) =>
      client.setQueryData<Photo[]>(keys.photos(albumId), (photos) =>
        photos && applyMove(photos, photoId, changed),
      ),
    onError: (error) => {
      toast.error("La photo n'a pas été déplacée", { description: messageOf(error) });
      void client.invalidateQueries({ queryKey: keys.photos(albumId) });
    },
  });
}

/** Affiche tout de suite un déplacement, avant la réponse du serveur. */
export const showMove = (albumId: string, photoId: string, changed: Slot[]): void => {
  queryClient.setQueryData<Photo[]>(keys.photos(albumId), (photos) =>
    photos && applyMove(photos, photoId, changed),
  );
};

/** Les photos que la personne connectée a elle-même supprimées. */
export const useTrashed = (albumId: string) =>
  useQuery({
    queryKey: keys.trash(albumId),
    queryFn: async () => (await api.get<{ photos: TrashedPhoto[] }>(`/albums/${albumId}/photos/trash`)).photos,
  });

export async function updateAlbum(albumId: string, changes: Record<string, unknown>): Promise<void> {
  const { album } = await api.patch<{ album: AlbumDetail }>(`/albums/${albumId}`, changes);
  queryClient.setQueryData(keys.album(albumId), album);
  await queryClient.invalidateQueries({ queryKey: keys.albums });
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
    mutationFn: (commentId: string) => api.del(`/comments/${commentId}`),
    onSuccess: () => refresh(-1),
    onError: (error) => toast.error("Le souvenir n'a pas été supprimé", { description: messageOf(error) }),
  });
  return { add, remove };
}
