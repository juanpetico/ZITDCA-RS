import { z } from 'zod';

export const appEnvSchema = z.enum(['local', 'staging', 'production']);
export type AppEnv = z.infer<typeof appEnvSchema>;

/** Respuesta de `GET /api/health`. La comparten la API (para construirla) y la SPA (para validarla). */
export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  env: appEnvSchema,
  db: z.boolean(),
  time: z.iso.datetime(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
