import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { z } from 'zod';

export interface Env {
  DB: D1Database;
  PHOTOS: R2Bucket;
  IMAGE_BASE_URL: string;
  /** S'il est défini, il faut ce code (ou une invitation) pour créer un compte. */
  SIGNUP_CODE?: string;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

export interface App {
  Bindings: Env;
  Variables: { user: SessionUser };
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
