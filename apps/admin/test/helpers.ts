import { env, exports } from 'cloudflare:workers';
import { hashPassword } from '../src/worker/auth/password';

export const ORIGEN = 'http://localhost';
export const USUARIO = 'taller';
export const FRASE = 'una frase larga de prueba';

/** Crea (o reemplaza) la cuenta única en la D1 del test. */
export async function crearUsuario(username = USUARIO, password = FRASE) {
  const h = await hashPassword(password);
  await env.DB.batch([
    env.DB.prepare('delete from usuario'),
    env.DB.prepare('insert into usuario (id, username, password_hash, salt, iteraciones) values (?, ?, ?, ?, ?)').bind(
      'U1',
      username,
      h.hash,
      h.salt,
      h.iteraciones,
    ),
  ]);
}

interface Opciones {
  method?: string;
  body?: unknown;
  cookie?: string;
  ip?: string;
  origin?: string | null;
}

/** Llama al Worker como lo haría la SPA: mismo Origin, JSON y cookie opcional. */
export function api(path: string, { method = 'GET', body, cookie, ip, origin = ORIGEN }: Opciones = {}) {
  const headers = new Headers();
  if (origin) headers.set('origin', origin);
  if (cookie) headers.set('cookie', cookie);
  if (ip) headers.set('cf-connecting-ip', ip);
  // FormData se envía tal cual (multipart); lo demás como JSON.
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers.set('content-type', 'application/json');
  return exports.default.fetch(`${ORIGEN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
  });
}

/** Extrae `__Host-zr_sid=<token>` del Set-Cookie para reenviarlo como Cookie. */
export function cookieDe(res: Response): string {
  const set = res.headers.get('set-cookie') ?? '';
  const m = /(__Host-zr_sid=[^;]+)/.exec(set);
  if (!m?.[1]) throw new Error(`Sin cookie de sesión en: ${set}`);
  return m[1];
}

export async function login(ip: string, extra: { remember?: boolean; password?: string } = {}) {
  return api('/api/auth/login', {
    method: 'POST',
    ip,
    body: { username: USUARIO, password: extra.password ?? FRASE, remember: extra.remember ?? true },
  });
}
