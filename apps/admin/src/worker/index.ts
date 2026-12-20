import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { createDb } from '@zitdcars/db';
import { appEnvSchema, type HealthResponse } from '@zitdcars/shared';
import { sql } from 'drizzle-orm';

export type AppBindings = { Bindings: Env };

const app = new Hono<AppBindings>().basePath('/api');

app.use('*', secureHeaders());
app.use('*', async (c, next) => {
  await next();
  // Las respuestas de la API nunca se cachean ni se indexan.
  c.header('Cache-Control', 'no-store');
  c.header('X-Robots-Tag', 'noindex, nofollow');
});

// Ruta pública (sin sesión): estado del Worker y conexión a D1.
app.get('/health', async (c) => {
  let db = false;
  try {
    const fila = await createDb(c.env.DB).get<{ ok: number }>(sql`select 1 as ok`);
    db = fila?.ok === 1;
  } catch {
    db = false;
  }

  const body: HealthResponse = {
    status: db ? 'ok' : 'degraded',
    env: appEnvSchema.parse(c.env.APP_ENV),
    db,
    time: new Date().toISOString(),
  };
  return c.json(body, db ? 200 : 503);
});

app.notFound((c) => c.json({ error: 'not_found' }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'internal_error' }, 500);
});

export default app satisfies ExportedHandler<Env>;
