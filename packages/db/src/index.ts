import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';

export * from './schema';
export { schema };

type D1 = Parameters<typeof drizzle>[0];

/** Crea el cliente Drizzle sobre el binding D1 del Worker. */
export function createDb(d1: D1) {
  return drizzle(d1, { schema });
}

export type Db = ReturnType<typeof createDb>;
