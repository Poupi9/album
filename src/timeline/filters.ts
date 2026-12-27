import type { Photo } from '../../shared/types.ts';
import { isUncertain } from '../photoCache.ts';

export type Filter = 'all' | 'liked' | 'mine' | 'commented' | 'uncertain';

const KEEP: Record<Filter, (photo: Photo, userId: string) => boolean> = {
  all: () => true,
  liked: (photo) => photo.likes > photo.dislikes,
  mine: (photo, userId) => photo.uploaderId === userId,
  commented: (photo) => photo.commentCount > 0,
  uncertain: isUncertain,
};

export const filterPhotos = (photos: Photo[], filter: Filter, userId: string): Photo[] =>
  filter === 'all' ? photos : photos.filter((photo) => KEEP[filter](photo, userId));
