const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Valida el token de Turnstile contra Cloudflare. `fetchFn` se inyecta en los tests. */
export async function verificarTurnstile(
  secret: string,
  token: string | undefined,
  ip: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  if (!token) return false;
  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  try {
    const res = await fetchFn(SITEVERIFY, { method: 'POST', body });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

export type PoliticaTurnstile = { modo: 'verificar'; secret: string } | { modo: 'omitir' } | { modo: 'mal_configurado' };

/**
 * En local, si no hay secreto, Turnstile se omite (desarrollo sin internet).
 * En staging y producción el secreto es obligatorio: si falta, el login falla cerrado.
 */
export function politicaTurnstile(env: Pick<Env, 'APP_ENV' | 'TURNSTILE_SECRET_KEY'>): PoliticaTurnstile {
  if (env.TURNSTILE_SECRET_KEY) return { modo: 'verificar', secret: env.TURNSTILE_SECRET_KEY };
  return env.APP_ENV === 'local' ? { modo: 'omitir' } : { modo: 'mal_configurado' };
}
