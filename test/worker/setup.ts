import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach } from 'vitest';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

const TABLES = [
  'photo_vectors', 'comments', 'votes', 'photos', 'memberships', 'albums', 'login_attempts', 'sessions', 'users',
];

// Chaque test part d'une base vide, quel que soit l'ordre des fichiers.
beforeEach(async () => {
  await env.DB.batch(TABLES.map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
});
