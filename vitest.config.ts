import path from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, 'migrations'));
  return {
    test: {
      projects: [
        {
          plugins: [
            cloudflareTest({
              // L'IA est remplacée dans les tests : aucun appel au vrai compte.
              remoteBindings: false,
              wrangler: { configPath: './wrangler.jsonc' },
              miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
            }),
          ],
          test: {
            name: 'worker',
            include: ['test/worker/**/*.test.ts'],
            setupFiles: ['./test/worker/setup.ts'],
          },
        },
        {
          test: {
            name: 'client',
            include: ['test/client/**/*.test.ts'],
            environment: 'node',
            // Un fuseau éloigné de la France : une erreur d'heure locale casse les tests.
            env: { TZ: 'Asia/Tokyo' },
          },
        },
      ],
    },
  };
});
