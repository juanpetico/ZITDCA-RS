import { healthResponseSchema, sessionResponseSchema, type SessionResponse } from '@zitdcars/shared';
import { queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';

/** Error de la API con el código que viene en `{ error }` (ver authErrorSchema en @zitdcars/shared). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly retryAfter?: number,
    /** Errores por campo (`datos_invalidos`, `patente_duplicada`). */
    readonly campos: Record<string, string> = {},
    /** Datos extra del error, p. ej. `vehiculoId` en `patente_duplicada`. */
    readonly extra: Record<string, unknown> = {},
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
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      retryAfter?: number;
      campos?: Record<string, string>;
    } & Record<string, unknown>;
    throw new ApiError(res.status, data.error ?? 'error_desconocido', data.retryAfter, data.campos ?? {}, data);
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
      return 'Revisa los datos marcados.';
    case 'no_encontrado':
      return 'No se encontró. Puede que se haya borrado.';
    case 'patente_duplicada':
      return 'Esa patente ya está registrada.';
    case 'vehiculo_con_ordenes':
      return 'No se puede borrar un vehículo con órdenes: guarda su historial. Si se vendió, cambia el dueño.';
    case 'cliente_con_ordenes':
      return 'No se puede borrar un cliente con órdenes a su nombre.';
    case 'elevador_ocupado':
      return 'Ese elevador está ocupado por otra orden.';
    case 'cliente_con_vehiculos':
      return 'No se puede borrar un cliente que tiene vehículos. Traspásalos o bórralos primero.';
    case 'presupuesto_decidido':
      return 'Este presupuesto ya fue respondido: no se puede cambiar.';
    case 'presupuesto_vacio':
      return 'Agrega al menos un ítem al presupuesto.';
    case 'presupuesto_enviado':
      return 'Solo se puede borrar un presupuesto que no se ha enviado.';
    case 'enlace_invalido':
      return 'Este link no es válido. Puede que el taller haya enviado uno más nuevo.';
    case 'enlace_vencido':
      return 'Este link venció. Pide al taller que te envíe uno nuevo.';
    case 'demasiadas_solicitudes':
      return 'Demasiadas solicitudes seguidas. Espera unos minutos e intenta de nuevo.';
    case 'dia_cerrado':
      return 'La caja de ese día ya está cerrada. Para corregirla, anula el cierre primero.';
    case 'orden_cancelada':
      return 'Esa orden está cancelada: no se le pueden cargar pagos ni gastos.';
    case 'ya_anulado':
      return 'Ya estaba anulado.';
    case 'informe_vacio':
      return 'No hay trabajos con esos filtros: no hay nada que compartir.';
    case 'no_autenticado':
      return 'Tu sesión terminó. Vuelve a iniciar sesión.';
    default:
      return 'Ocurrió un error en el servidor. Intenta de nuevo.';
  }
}
