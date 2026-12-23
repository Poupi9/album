import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { z } from 'zod';
import type { DateSource, Role, Theme, User } from '../shared/types.ts';

export interface Env {
  DB: D1Database;
  PHOTOS: R2Bucket;
  IMAGE_BASE_URL: string;
  /** Le code à donner (ou une invitation) pour créer un compte. Obligatoire en ligne. */
  SIGNUP_CODE?: string;
}

export interface AlbumRow {
  id: string;
  title: string;
  start_date: string | null;
  end_date: string | null;
  theme: Theme;
  invite_code: string;
  password_hash: string;
  creator_id: string;
  created_at: number;
}

export interface PhotoRow {
  id: string;
  album_id: string;
  uploader_id: string;
  taken_at: number;
  taken_at_source: DateSource;
  sort_at: number;
  album_key: string;
  thumb_key: string;
  deleted_at: number | null;
}

export interface App {
  Bindings: Env;
  Variables: {
    /** Posé par requireUser. */
    user: User;
    /** Posés par requireMember et requirePhoto. */
    album: AlbumRow;
    role: Role;
    /** Posé par requirePhoto. */
    photo: PhotoRow;
  };
}

export class ApiFailure extends HTTPException {
  constructor(
    status: ContentfulStatusCode,
    readonly code: string,
    message: string,
  ) {
    super(status, { message });
  }
}

export function fail(status: ContentfulStatusCode, code: string, message: string): never {
  throw new ApiFailure(status, code, message);
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    fail(400, 'invalid', result.error.issues[0]?.message ?? 'Requête invalide.');
  }
  return result.data;
}

export async function readJson<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  return parse(schema, await c.req.json().catch(() => null));
}

export function errorResponse(error: Error, c: Context): Response {
  if (error instanceof ApiFailure) {
    return c.json(
      { error: { code: error.code, message: error.message } },
      error.status as ContentfulStatusCode,
    );
  }
  if (error instanceof HTTPException) {
    return c.json(
      { error: { code: 'bad_request', message: 'Requête invalide.' } },
      error.status as ContentfulStatusCode,
    );
  }
  console.error(error);
  return c.json(
    { error: { code: 'internal', message: 'Une erreur est survenue. Réessaie dans un instant.' } },
    500,
  );
}
