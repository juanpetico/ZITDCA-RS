import { defineConfig } from 'drizzle-kit';

// Solo se usa para *generar* migraciones SQL (`pnpm --filter @zitdcars/db generate`).
// Las aplica Wrangler (`wrangler d1 migrations apply`) desde apps/admin, que apunta a ./migrations.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/schema.ts',
  out: './migrations',
});
