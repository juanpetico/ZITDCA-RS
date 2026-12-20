import { eq, intentosLogin, type Db } from '@zitdcars/db';

/** 5 fallos seguidos desde la misma IP → bloqueo de 15 minutos. */
export const MAX_FALLOS = 5;
export const BLOQUEO_MS = 15 * 60 * 1000;
/** Los fallos se olvidan si pasan 15 minutos sin otro intento fallido. */
const VENTANA_MS = 15 * 60 * 1000;

/** Devuelve hasta cuándo está bloqueada la IP, o null si puede intentar. */
export async function bloqueadoHasta(db: Db, ip: string): Promise<Date | null> {
  const fila = await db.query.intentosLogin.findFirst({ where: eq(intentosLogin.ip, ip) });
  if (!fila?.bloqueadoHasta) return null;
  const hasta = new Date(fila.bloqueadoHasta);
  return hasta.getTime() > Date.now() ? hasta : null;
}

/** Suma un fallo. Devuelve la fecha de bloqueo si con este fallo se alcanzó el máximo. */
export async function registrarFallo(db: Db, ip: string): Promise<Date | null> {
  const ahora = Date.now();
  const fila = await db.query.intentosLogin.findFirst({ where: eq(intentosLogin.ip, ip) });

  const bloqueoTerminado = fila?.bloqueadoHasta != null && Date.parse(fila.bloqueadoHasta) <= ahora;
  const ventanaVencida = fila != null && ahora - Date.parse(fila.updatedAt) > VENTANA_MS;
  const fallos = !fila || bloqueoTerminado || ventanaVencida ? 1 : fila.fallos + 1;
  const hasta = fallos >= MAX_FALLOS ? new Date(ahora + BLOQUEO_MS) : null;

  const valores = {
    fallos,
    bloqueadoHasta: hasta?.toISOString() ?? null,
    updatedAt: new Date(ahora).toISOString(),
  };
  await db
    .insert(intentosLogin)
    .values({ ip, ...valores })
    .onConflictDoUpdate({ target: intentosLogin.ip, set: valores });
  return hasta;
}

export async function limpiarFallos(db: Db, ip: string) {
  await db.delete(intentosLogin).where(eq(intentosLogin.ip, ip));
}
