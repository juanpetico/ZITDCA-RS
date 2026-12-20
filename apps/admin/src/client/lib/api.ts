import { healthResponseSchema, sessionResponseSchema, type SessionResponse } from '@zitdcars/shared';
import { queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';

/** Error de la API con el código que viene en `{ error }` (ver authErrorSchema en @zitdcars/shared). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly retryAfter?: number,
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

interface Opciones {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
}

/**
 * Llama a la API del propio admin. La cookie de sesión viaja sola (mismo origen) y el
 * navegador agrega el encabezado Origin que la API exige en los POST/PUT/PATCH/DELETE.
 */
export async function api<T extends z.ZodType>(path: string, schema: T, opts?: Opciones): Promise<z.infer<T>>;
export async function api(path: string, schema?: undefined, opts?: Opciones): Promise<void>;
export async function api(path: string, schema?: z.ZodType, { method = 'GET', body }: Opciones = {}) {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'sin_conexion');
  }

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string; retryAfter?: number };
    throw new ApiError(res.status, data.error ?? 'error_desconocido', data.retryAfter);
  }
  if (!schema || res.status === 204) return undefined;
  return schema.parse(await res.json());
}

/** La sesión actual, o null si no hay (401). */
export const sesionQuery = queryOptions({
  queryKey: ['sesion'],
  queryFn: async (): Promise<SessionResponse | null> => {
    try {
      return await api('/api/auth/me', sessionResponseSchema);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  },
  staleTime: 5 * 60_000,
});

export const healthQuery = queryOptions({
  queryKey: ['health'],
  queryFn: () => api('/api/health', healthResponseSchema),
});

/** Mensaje en español para mostrar al usuario según el error de la API. */
export function mensajeDeError(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Ocurrió un error inesperado. Intenta de nuevo.';
  switch (e.code) {
    case 'sin_conexion':
      return 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.';
    case 'credenciales_invalidas':
      return 'Usuario o frase de contraseña incorrectos.';
    case 'bloqueado': {
      const min = Math.max(1, Math.ceil((e.retryAfter ?? 900) / 60));
      return `Demasiados intentos fallidos. Vuelve a intentar en ${min} ${min === 1 ? 'minuto' : 'minutos'}.`;
    }
    case 'turnstile_invalido':
      return 'No pudimos verificar que no eres un robot. Intenta de nuevo.';
    case 'password_actual_incorrecta':
      return 'La frase actual no es correcta.';
    case 'datos_invalidos':
      return 'Revisa los datos ingresados.';
    case 'no_autenticado':
      return 'Tu sesión terminó. Vuelve a iniciar sesión.';
    default:
      return 'Ocurrió un error en el servidor. Intenta de nuevo.';
  }
}
