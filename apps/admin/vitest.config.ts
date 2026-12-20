import path from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// Los tests corren dentro de workerd (Miniflare) con los bindings del entorno local
// de wrangler.jsonc. Cada archivo de test parte con una D1 aislada y las migraciones aplicadas.
export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, '../../packages/db/migrations'));

  return {
    plugins: [
      cloudflareTest({
        main: './src/worker/index.ts',
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: { TEST_MIGRATIONS: migrations },
        },
      }),
    ],
    test: {
      include: ['test/**/*.test.ts'],
      setupFiles: ['./test/apply-migrations.ts'],
    },
  };
});
