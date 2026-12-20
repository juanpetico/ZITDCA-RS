import { desc, eq, iniciosSesion, lt, ne, sesiones, usuario } from '@zitdcars/db';
import {
  cambiarPasswordSchema,
  loginRequestSchema,
  type AuthConfig,
  type SessionResponse,
} from '@zitdcars/shared';
import { Hono, type Context } from 'hono';
import type { z } from 'zod';
import { nuevoId } from '../auth/crypto';
import { bloqueadoHasta, limpiarFallos, registrarFallo } from '../auth/intentos';
import { HASH_RELLENO, hashPassword, verifyPassword } from '../auth/password';
import { borrarCookieSesion, borrarSesionesVencidas, crearSesion, escribirCookieSesion } from '../auth/sesion';
import { politicaTurnstile, verificarTurnstile } from '../auth/turnstile';
import { ipCliente, type AppEnv } from '../middleware';

const RETENCION_INICIOS_MS = 90 * 24 * 60 * 60 * 1000;

async function leerJson<T extends z.ZodType>(c: Context<AppEnv>, schema: T): Promise<z.infer<T> | null> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return null;
  }
  const r = schema.safeParse(body);
  return r.success ? r.data : null;
}

function respuestaBloqueo(c: Context<AppEnv>, hasta: Date) {
  const segundos = Math.max(1, Math.ceil((hasta.getTime() - Date.now()) / 1000));
  c.header('Retry-After', String(segundos));
  return c.json({ error: 'bloqueado', retryAfter: segundos }, 429);
}

export const auth = new Hono<AppEnv>();

// ── Rutas públicas ────────────────────────────────────────────────────────────

auth.get('/config', (c) => {
  const body: AuthConfig = { turnstileSiteKey: c.env.TURNSTILE_SITE_KEY || null };
  return c.json(body);
});

auth.post('/login', async (c) => {
  const datos = await leerJson(c, loginRequestSchema);
  if (!datos) return c.json({ error: 'datos_invalidos' }, 400);

  const db = c.get('db');
  const ip = ipCliente(c);
  const claveIp = ip ?? 'local';

  // 1. IP bloqueada: se responde antes de gastar CPU en el hash.
  const bloqueo = await bloqueadoHasta(db, claveIp);
  if (bloqueo) return respuestaBloqueo(c, bloqueo);

  // 2. Turnstile.
  const politica = politicaTurnstile(c.env);
  if (politica.modo === 'mal_configurado') {
    console.error('TURNSTILE_SECRET_KEY no está configurado en', c.env.APP_ENV);
    return c.json({ error: 'internal_error' }, 500);
  }
  if (politica.modo === 'verificar' && !(await verificarTurnstile(politica.secret, datos.turnstileToken, ip))) {
    return c.json({ error: 'turnstile_invalido' }, 400);
  }

  // 3. Credenciales. Si el usuario no existe se calcula igual un hash (mismo tiempo de respuesta).
  const cuenta = await db.query.usuario.findFirst({ where: eq(usuario.username, datos.username.toLowerCase()) });
  const coincide = await verifyPassword(
    datos.password,
    cuenta ? { hash: cuenta.passwordHash, salt: cuenta.salt, iteraciones: cuenta.iteraciones } : HASH_RELLENO,
  );
  const exito = cuenta != null && coincide;
  const userAgent = c.req.header('user-agent')?.slice(0, 300) ?? null;

  await db.insert(iniciosSesion).values({ id: nuevoId(), exito, ip, userAgent });

  if (!exito) {
    const hasta = await registrarFallo(db, claveIp);
    if (hasta) return respuestaBloqueo(c, hasta);
    return c.json({ error: 'credenciales_invalidas' }, 401);
  }

  await limpiarFallos(db, claveIp);
  await borrarSesionesVencidas(db);
  await db
    .delete(iniciosSesion)
    .where(lt(iniciosSesion.createdAt, new Date(Date.now() - RETENCION_INICIOS_MS).toISOString()));

  const { token, sesion } = await crearSesion(db, { persistente: datos.remember, userAgent });
  escribirCookieSesion(c, token, sesion);
  const body: SessionResponse = { username: cuenta.username };
  return c.json(body);
});

// ── Rutas con sesión ─────────────────────────────────────────────────────────

// La sesión la exige el middleware global de src/worker/index.ts.

auth.get('/me', async (c) => {
  const cuenta = await c.get('db').query.usuario.findFirst();
  if (!cuenta) return c.json({ error: 'no_autenticado' }, 401);
  const body: SessionResponse = { username: cuenta.username };
  return c.json(body);
});

auth.post('/logout', async (c) => {
  await c.get('db').delete(sesiones).where(eq(sesiones.id, c.get('sesion').id));
  borrarCookieSesion(c);
  return c.body(null, 204);
});

auth.get('/sesiones', async (c) => {
  const actual = c.get('sesion').id;
  const filas = await c.get('db').query.sesiones.findMany({ orderBy: desc(sesiones.lastSeenAt) });
  return c.json({
    sesiones: filas
      .filter((s) => Date.parse(s.expiresAt) > Date.now())
      .map((s) => ({
        id: s.id,
        actual: s.id === actual,
        persistente: s.persistente,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt,
        expiresAt: s.expiresAt,
      })),
  });
});

/** Cierra la sesión en todos los demás dispositivos (la actual sigue abierta). */
auth.post('/sesiones/cerrar-otras', async (c) => {
  await c.get('db').delete(sesiones).where(ne(sesiones.id, c.get('sesion').id));
  return c.body(null, 204);
});

auth.delete('/sesiones/:id', async (c) => {
  const id = c.req.param('id');
  await c.get('db').delete(sesiones).where(eq(sesiones.id, id));
  if (id === c.get('sesion').id) borrarCookieSesion(c);
  return c.body(null, 204);
});

auth.post('/password', async (c) => {
  const datos = await leerJson(c, cambiarPasswordSchema);
  if (!datos) return c.json({ error: 'datos_invalidos' }, 400);

  const db = c.get('db');
  const claveIp = ipCliente(c) ?? 'local';
  const bloqueo = await bloqueadoHasta(db, claveIp);
  if (bloqueo) return respuestaBloqueo(c, bloqueo);

  const cuenta = await db.query.usuario.findFirst();
  if (!cuenta) return c.json({ error: 'no_autenticado' }, 401);

  const ok = await verifyPassword(datos.actual, {
    hash: cuenta.passwordHash,
    salt: cuenta.salt,
    iteraciones: cuenta.iteraciones,
  });
  if (!ok) {
    // Cuenta como intento fallido: una sesión robada no sirve para adivinar la frase.
    const hasta = await registrarFallo(db, claveIp);
    if (hasta) return respuestaBloqueo(c, hasta);
    return c.json({ error: 'password_actual_incorrecta' }, 400);
  }

  const nuevo = await hashPassword(datos.nueva);
  await db
    .update(usuario)
    .set({ passwordHash: nuevo.hash, salt: nuevo.salt, iteraciones: nuevo.iteraciones, updatedAt: new Date().toISOString() })
    .where(eq(usuario.id, cuenta.id));
  // Al cambiar la frase se cierran las demás sesiones.
  await db.delete(sesiones).where(ne(sesiones.id, c.get('sesion').id));
  await limpiarFallos(db, claveIp);
  return c.body(null, 204);
});

auth.get('/inicios', async (c) => {
  const filas = await c.get('db').query.iniciosSesion.findMany({ orderBy: desc(iniciosSesion.createdAt), limit: 20 });
  return c.json({ inicios: filas });
});
