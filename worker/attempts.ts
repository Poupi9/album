import { fail } from './http.ts';

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;

export async function assertNotBlocked(db: D1Database, key: string): Promise<void> {
  const row = await db
    .prepare('SELECT COUNT(*) AS failures FROM login_attempts WHERE key = ? AND at > ?')
    .bind(key, Date.now() - WINDOW_MS)
    .first<{ failures: number }>();
  if ((row?.failures ?? 0) >= MAX_FAILURES) {
    fail(429, 'too_many_attempts', "Trop d'essais. Attends un quart d'heure avant de réessayer.");
  }
}

export async function recordAttempt(db: D1Database, key: string): Promise<void> {
  await db.prepare('INSERT INTO login_attempts (key, at) VALUES (?, ?)').bind(key, Date.now()).run();
}
