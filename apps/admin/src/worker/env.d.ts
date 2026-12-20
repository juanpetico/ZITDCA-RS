// Secretos y variables opcionales que `wrangler types` no conoce (se cargan con
// `wrangler secret put` o en .dev.vars). Se fusionan con el Env generado.
interface __BaseEnv_Env {
  /** Secreto de Turnstile. Obligatorio en staging y producción; opcional en local. */
  TURNSTILE_SECRET_KEY?: string;
  /** Clave pública (site key) del widget de Turnstile. Sin ella la SPA no muestra el widget. */
  TURNSTILE_SITE_KEY?: string;
}
