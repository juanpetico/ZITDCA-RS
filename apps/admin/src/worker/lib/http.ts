import { sql, type SQL } from '@zitdcars/db';
import type { Context } from 'hono';
import type { z } from 'zod';
import type { AppEnv } from '../middleware';

type Resultado<T> = { ok: true; data: T } | { ok: false; res: Response };

/**
 * Lee el cuerpo JSON y lo valida con zod. Si falla responde 400 con
 * `{ error: 'datos_invalidos', campos: { campo: mensaje } }` para que la SPA marque cada campo.
 */
export async function validarJson<T extends z.ZodType>(c: Context<AppEnv>, schema: T): Promise<Resultado<z.output<T>>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return { ok: false, res: c.json({ error: 'datos_invalidos', campos: {} }, 400) };
  }
  const r = schema.safeParse(body);
  if (r.success) return { ok: true, data: r.data };
  const campos: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const campo = String(issue.path[0] ?? '_');
    campos[campo] ??= issue.message;
  }
  return { ok: false, res: c.json({ error: 'datos_invalidos', campos }, 400) };
}

export const noEncontrado = (c: Context<AppEnv>) => c.json({ error: 'no_encontrado' }, 404);

/** Escapa `%`, `_` y `\` para usar texto del usuario dentro de un LIKE. */
export function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/** `columna LIKE '%texto%'` con el texto escapado. */
export function contiene(columna: SQL | SQL.Aliased | { getSQL(): SQL }, texto: string): SQL {
  return sql`${columna} like ${`%${escaparLike(texto)}%`} escape '\\'`;
}

/** Entero de la query string acotado a [min, max]. */
export function enteroQuery(valor: string | undefined, porDefecto: number, min: number, max: number): number {
  const n = Number(valor);
  if (!Number.isInteger(n)) return porDefecto;
  return Math.min(max, Math.max(min, n));
}
