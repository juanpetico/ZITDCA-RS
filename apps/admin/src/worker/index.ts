import { sql } from '@zitdcars/db';
import { appEnvSchema, type HealthResponse } from '@zitdcars/shared';
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { conDb, requerirSesion, verificarOrigen, type AppEnv } from './middleware';
import { auth } from './routes/auth';
import { buscarRoutes } from './routes/buscar';
import { cajaRoutes, cuentaOrdenRoutes } from './routes/caja';
import { clientesRoutes } from './routes/clientes';
import { fotosRoutes, subirFotosRoutes } from './routes/fotos';
import { informePublicoRoutes, informesRoutes } from './routes/informes';
import { ordenesRoutes } from './routes/ordenes';
import { presupuestosRoutes } from './routes/presupuestos';
import { publicoRoutes } from './routes/publico';
import { vehiculosRoutes } from './routes/vehiculos';

/**
 * Rutas que NO exigen sesión. Todo lo demás bajo /api/* pasa por `requerirSesion`
 * (también las rutas inexistentes: sin sesión responden 401, no 404).
 */
const RUTAS_PUBLICAS = new Set(['/api/health', '/api/auth/config', '/api/auth/login']);
/** Links públicos con token (presupuestos e informes): sin sesión, con su propio rate limit. */
const esPublica = (path: string) => RUTAS_PUBLICAS.has(path) || path.startsWith('/api/p/') || path.startsWith('/api/i/');

const app = new Hono<AppEnv>().basePath('/api');

app.use(
  '*',
  secureHeaders({
    // La API solo devuelve JSON: no carga nada ni se puede incrustar.
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    strictTransportSecurity: 'max-age=31536000; includeSubDomains',
    referrerPolicy: 'no-referrer',
  }),
);
app.use('*', async (c, next) => {
  await next();
  // Las respuestas de la API no se cachean (salvo las fotos, que lo declaran ellas) ni se indexan.
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
  c.header('X-Robots-Tag', 'noindex, nofollow');
});
app.use('*', verificarOrigen);
app.use('*', conDb);
app.use('*', async (c, next) => (esPublica(c.req.path) ? next() : requerirSesion(c, next)));

// Ruta pública: estado del Worker y conexión a D1.
app.get('/health', async (c) => {
  let db = false;
  try {
    const fila = await c.get('db').get<{ ok: number }>(sql`select 1 as ok`);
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

app.route('/auth', auth);
app.route('/clientes', clientesRoutes);
app.route('/vehiculos', vehiculosRoutes);
app.route('/buscar', buscarRoutes);
app.route('/ordenes', ordenesRoutes);
app.route('/ordenes', subirFotosRoutes);
app.route('/ordenes', cuentaOrdenRoutes);
app.route('/caja', cajaRoutes);
app.route('/fotos', fotosRoutes);
app.route('/presupuestos', presupuestosRoutes);
app.route('/p', publicoRoutes);
app.route('/informes', informesRoutes);
app.route('/i', informePublicoRoutes);

app.notFound((c) => c.json({ error: 'not_found' }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'internal_error' }, 500);
});

export default app satisfies ExportedHandler<Env>;
