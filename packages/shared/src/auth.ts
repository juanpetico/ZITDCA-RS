import { z } from 'zod';

/** Largo mínimo de la frase de contraseña: la cuenta es compartida, así que se exige una frase larga. */
export const PASSWORD_MIN = 14;
export const PASSWORD_MAX = 200;

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'El usuario debe tener al menos 3 caracteres')
  .max(40, 'El usuario puede tener hasta 40 caracteres')
  .regex(/^[a-zA-Z0-9._-]+$/, 'Usa solo letras, números, punto, guion o guion bajo');

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `La frase debe tener al menos ${PASSWORD_MIN} caracteres`)
  .max(PASSWORD_MAX, `La frase puede tener hasta ${PASSWORD_MAX} caracteres`);

/** `POST /api/auth/login`. La contraseña no se valida por largo aquí: solo se compara. */
export const loginRequestSchema = z.object({
  username: z.string().trim().min(1).max(40),
  password: z.string().min(1).max(PASSWORD_MAX),
  remember: z.boolean().default(true),
  turnstileToken: z.string().max(4096).optional(),
});
export type LoginRequest = z.input<typeof loginRequestSchema>;

/** `POST /api/auth/password`. */
export const cambiarPasswordSchema = z
  .object({
    actual: z.string().min(1).max(PASSWORD_MAX),
    nueva: passwordSchema,
  })
  .refine((v) => v.actual !== v.nueva, {
    message: 'La nueva frase debe ser distinta de la actual',
    path: ['nueva'],
  });
export type CambiarPasswordRequest = z.infer<typeof cambiarPasswordSchema>;

export const sessionResponseSchema = z.object({ username: z.string() });
export type SessionResponse = z.infer<typeof sessionResponseSchema>;

export const authConfigSchema = z.object({ turnstileSiteKey: z.string().nullable() });
export type AuthConfig = z.infer<typeof authConfigSchema>;

export const sesionActivaSchema = z.object({
  id: z.string(),
  actual: z.boolean(),
  persistente: z.boolean(),
  userAgent: z.string().nullable(),
  createdAt: z.string(),
  lastSeenAt: z.string(),
  expiresAt: z.string(),
});
export const sesionesResponseSchema = z.object({ sesiones: z.array(sesionActivaSchema) });
export type SesionActiva = z.infer<typeof sesionActivaSchema>;

export const inicioSesionSchema = z.object({
  id: z.string(),
  exito: z.boolean(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  createdAt: z.string(),
});
export const iniciosResponseSchema = z.object({ inicios: z.array(inicioSesionSchema) });
export type InicioSesionItem = z.infer<typeof inicioSesionSchema>;

/** Códigos de error que la API devuelve en `{ error }` y la SPA traduce a mensajes. */
export const authErrorSchema = z.enum([
  'no_autenticado',
  'credenciales_invalidas',
  'bloqueado',
  'turnstile_invalido',
  'origen_invalido',
  'password_actual_incorrecta',
  'datos_invalidos',
]);
export type AuthError = z.infer<typeof authErrorSchema>;
