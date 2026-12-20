import { eq, lt, sesiones, type Db, type Sesion } from '@zitdcars/db';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppEnv } from '../middleware';
import { nuevoId, randomToken, sha256Hex } from './crypto';

/** Se envía como `__Host-zr_sid`: obliga Secure, Path=/ y sin Domain. */
const COOKIE = 'zr_sid';

const HORA = 60 * 60 * 1000;
export const DURACION_PERSISTENTE_MS = 30 * 24 * HORA;
export const DURACION_CORTA_MS = 12 * HORA;
/** La expiración deslizante solo escribe en D1 si pasó al menos este tiempo desde la última renovación. */
const RENOVAR_CADA_MS = HORA;

const duracion = (persistente: boolean) => (persistente ? DURACION_PERSISTENTE_MS : DURACION_CORTA_MS);

export async function crearSesion(db: Db, opts: { persistente: boolean; userAgent: string | null }) {
  const token = randomToken(32);
  const ahora = Date.now();
  const fila = {
    id: nuevoId(ahora),
    tokenHash: await sha256Hex(token),
    expiresAt: new Date(ahora + duracion(opts.persistente)).toISOString(),
    createdAt: new Date(ahora).toISOString(),
    lastSeenAt: new Date(ahora).toISOString(),
    userAgent: opts.userAgent?.slice(0, 300) ?? null,
    persistente: opts.persistente,
  };
  await db.insert(sesiones).values(fila);
  return { token, sesion: fila satisfies Sesion };
}

/** Busca la sesión del token. Devuelve null si no existe o venció (y en ese caso la borra). */
export async function buscarSesion(db: Db, token: string): Promise<Sesion | null> {
  const sesion = await db.query.sesiones.findFirst({ where: eq(sesiones.tokenHash, await sha256Hex(token)) });
  if (!sesion) return null;
  if (Date.parse(sesion.expiresAt) <= Date.now()) {
    await db.delete(sesiones).where(eq(sesiones.id, sesion.id));
    return null;
  }
  return sesion;
}

/** Expiración deslizante: extiende la sesión si se usó después de la última renovación. */
export async function renovarSiCorresponde(db: Db, sesion: Sesion): Promise<Sesion | null> {
  const ahora = Date.now();
  if (ahora - Date.parse(sesion.lastSeenAt) < RENOVAR_CADA_MS) return null;
  const renovada = {
    ...sesion,
    lastSeenAt: new Date(ahora).toISOString(),
    expiresAt: new Date(ahora + duracion(sesion.persistente)).toISOString(),
  };
  await db
    .update(sesiones)
    .set({ lastSeenAt: renovada.lastSeenAt, expiresAt: renovada.expiresAt })
    .where(eq(sesiones.id, sesion.id));
  return renovada;
}

export async function borrarSesionesVencidas(db: Db) {
  await db.delete(sesiones).where(lt(sesiones.expiresAt, new Date().toISOString()));
}

/**
 * Solo en local: si se entra por HTTP con la IP del PC (p. ej. desde el celular en la misma Wi-Fi),
 * el navegador rechaza las cookies Secure y `__Host-`. En ese caso se usa una cookie normal.
 * En staging y producción (siempre HTTPS) nunca aplica.
 */
function cookieLocalInsegura(c: Context<AppEnv>): boolean {
  if (c.env.APP_ENV !== 'local') return false;
  const url = new URL(c.req.url);
  return url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

export function leerCookieSesion(c: Context<AppEnv>): string | undefined {
  return cookieLocalInsegura(c) ? getCookie(c, COOKIE) : getCookie(c, COOKIE, 'host');
}

export function escribirCookieSesion(c: Context<AppEnv>, token: string, sesion: Pick<Sesion, 'persistente' | 'expiresAt'>) {
  const insegura = cookieLocalInsegura(c);
  setCookie(c, COOKIE, token, {
    ...(insegura ? {} : { prefix: 'host' as const }),
    httpOnly: true,
    secure: !insegura,
    sameSite: 'Lax',
    path: '/',
    // Sin "mantener sesión" la cookie muere al cerrar el navegador (y en el servidor a las 12 h).
    ...(sesion.persistente ? { expires: new Date(sesion.expiresAt) } : {}),
  });
}

export function borrarCookieSesion(c: Context<AppEnv>) {
  if (cookieLocalInsegura(c)) deleteCookie(c, COOKIE, { path: '/' });
  else deleteCookie(c, COOKIE, { prefix: 'host', path: '/', secure: true });
}
