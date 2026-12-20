import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from './health';

describe('healthResponseSchema', () => {
  it('acepta una respuesta válida', () => {
    const r = healthResponseSchema.safeParse({
      status: 'ok',
      env: 'local',
      db: true,
      time: new Date().toISOString(),
    });
    expect(r.success).toBe(true);
  });

  it('rechaza un entorno desconocido', () => {
    const r = healthResponseSchema.safeParse({ status: 'ok', env: 'dev', db: true, time: new Date().toISOString() });
    expect(r.success).toBe(false);
  });
});
