export class ApiError extends Error {
  /** status vaut 0 quand le serveur n'a pas pu être joint. */
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Vrai si la même demande peut réussir plus tard. */
  get retryable(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined || isForm ? undefined : { 'content-type': 'application/json' },
      body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
      // Un vote (seul usage de PUT) doit arriver même si on ferme la page juste après.
      keepalive: method === 'PUT',
    });
  } catch {
    throw new ApiError(0, 'network', 'La connexion a été coupée. Vérifie ton réseau.');
  }
  const payload = (await response.json().catch(() => null)) as
    | (T & { error?: { code: string; message: string } })
    | null;
  if (!response.ok || payload === null) {
    throw new ApiError(
      response.ok ? 502 : response.status,
      payload?.error?.code ?? 'unknown',
      payload?.error?.message ?? 'Le site ne répond pas correctement. Réessaie dans un instant.',
    );
  }
  return payload;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
};
