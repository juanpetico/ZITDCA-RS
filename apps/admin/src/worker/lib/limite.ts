import { limitesUso, sql, type Db } from '@zitdcars/db';

/**
 * Rate limit de ventana fija guardado en D1, para las rutas públicas (sin sesión).
 * Suma un uso a `clave` y devuelve true si todavía está dentro del máximo.
 * Un solo UPSERT atómico: reinicia el conteo cuando la ventana venció.
 */
export async function dentroDelLimite(db: Db, clave: string, max: number, ventanaMs: number): Promise<boolean> {
  const ahora = new Date();
  const corte = new Date(ahora.getTime() - ventanaMs).toISOString();
  const [fila] = await db
    .insert(limitesUso)
    .values({ clave, conteo: 1, ventanaInicio: ahora.toISOString() })
    .onConflictDoUpdate({
      target: limitesUso.clave,
      set: {
        conteo: sql`case when ${limitesUso.ventanaInicio} < ${corte} then 1 else ${limitesUso.conteo} + 1 end`,
        ventanaInicio: sql`case when ${limitesUso.ventanaInicio} < ${corte} then ${ahora.toISOString()} else ${limitesUso.ventanaInicio} end`,
      },
    })
    .returning({ conteo: limitesUso.conteo });
  return (fila?.conteo ?? 1) <= max;
}
