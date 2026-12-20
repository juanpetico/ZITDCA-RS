import { createDb, type Db, type Sesion } from '@zitdcars/db';
import { createMiddleware } from 'hono/factory';
import { borrarCookieSesion, buscarSesion, escribirCookieSesion, leerCookieSesion, renovarSiCorresponde } from './auth/sesion';

export type AppEnv = {
  Bindings: Env;
  Variables: { db: Db; sesion: Sesion };
};

/** Un cliente Drizzle por request. */
export const conDb = createMiddleware<AppEnv>(async (c, next) => {
  c.set('db', createDb(c.env.DB));
  await next();
});

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defensa CSRF junto con SameSite=Lax: toda petición que modifica algo debe traer
 * un `Origin` igual al del propio admin. Sin `Origin` también se rechaza.
 */
export const verificarOrigen = createMiddleware<AppEnv>(async (c, next) => {
  if (!METODOS_SEGUROS.has(c.req.method)) {
    const origin = c.req.header('origin');
    if (!origin || origin !== new URL(c.req.url).origin) {
      return c.json({ error: 'origen_invalido' }, 403);
    }
  }
  await next();
});

/** Exige una sesión válida (cookie) y renueva su expiración deslizante. */
export const requerirSesion = createMiddleware<AppEnv>(async (c, next) => {
  const token = leerCookieSesion(c);
  const db = c.get('db');
  const sesion = token ? await buscarSesion(db, token) : null;
  if (!token || !sesion) {
    if (token) borrarCookieSesion(c);
    return c.json({ error: 'no_autenticado' }, 401);
  }

  const renovada = await renovarSiCorresponde(db, sesion);
  if (renovada) escribirCookieSesion(c, token, renovada);
  c.set('sesion', renovada ?? sesion);
  await next();
});

/** IP del cliente según Cloudflare. En local (sin el encabezado) se agrupa como "local". */
export function ipCliente(c: { req: { header(n: string): string | undefined } }): string | null {
  return c.req.header('cf-connecting-ip') ?? null;
}
