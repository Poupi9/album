import type { D1Migration } from '@cloudflare/vitest-plugin';
import type { Env as AppEnv } from '../../worker/http.ts';

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import('../../worker/index.ts');
    }
    interface Env extends AppEnv {
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
