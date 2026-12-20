import { healthResponseSchema } from '@zitdcars/shared';
import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

describe('GET /api/health', () => {
  it('responde 200 con la D1 conectada', async () => {
    const res = await exports.default.fetch('http://localhost/api/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = healthResponseSchema.parse(await res.json());
    expect(body).toMatchObject({ status: 'ok', db: true, env: 'local' });
  });

  it('la migración inicial creó las tablas de auth', async () => {
    const { results } = await env.DB.prepare(
      "select name from sqlite_master where type = 'table' and name in ('usuario', 'sesiones', 'intentos_login') order by name",
    ).all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(['intentos_login', 'sesiones', 'usuario']);
  });

  it('las rutas desconocidas de la API devuelven 404 JSON', async () => {
    const res = await exports.default.fetch('http://localhost/api/no-existe');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });
});
