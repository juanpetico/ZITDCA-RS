import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';

export * from './schema';
// Operadores de consulta re-exportados: así las apps usan la MISMA copia de drizzle-orm que el
// esquema (pnpm puede instalar varias según las peer deps de cada paquete y los tipos chocan).
export { and, asc, count, desc, eq, gt, gte, inArray, isNull, like, lt, lte, ne, or, sql } from 'drizzle-orm';
export type { SQL } from 'drizzle-orm';
export type { BatchItem } from 'drizzle-orm/batch';
export { schema };

type D1 = Parameters<typeof drizzle>[0];

/** Crea el cliente Drizzle sobre el binding D1 del Worker. */
export function createDb(d1: D1) {
  return drizzle(d1, { schema });
}

export type Db = ReturnType<typeof createDb>;
