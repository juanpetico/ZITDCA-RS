import { describe, expect, it } from 'vitest';
import { nuevoId, randomToken, timingSafeEqual } from '../src/worker/auth/crypto';
import { HASH_RELLENO, PBKDF2_ITERACIONES, hashPassword, verifyPassword } from '../src/worker/auth/password';
import { politicaTurnstile, verificarTurnstile } from '../src/worker/auth/turnstile';

describe('password (PBKDF2)', () => {
  it('verifica la frase correcta y rechaza otras', async () => {
    const h = await hashPassword('frase de prueba larga');
    expect(h.iteraciones).toBe(PBKDF2_ITERACIONES);
    expect(await verifyPassword('frase de prueba larga', h)).toBe(true);
    expect(await verifyPassword('frase de prueba larg', h)).toBe(false);
  });

  it('usa una sal distinta cada vez', async () => {
    const a = await hashPassword('misma frase larga');
    const b = await hashPassword('misma frase larga');
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });

  it('el hash de relleno no coincide con nada', async () => {
    expect(await verifyPassword('', HASH_RELLENO)).toBe(false);
  });
});

describe('crypto', () => {
  it('timingSafeEqual compara contenido y largo', () => {
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2, 0]))).toBe(false);
  });

  it('randomToken entrega 256 bits en base64url', () => {
    const t = randomToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(t);
  });

  it('nuevoId genera ULIDs ordenables por fecha', () => {
    const a = nuevoId(1_700_000_000_000);
    const b = nuevoId(1_700_000_000_001);
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(a < b).toBe(true);
  });
});

describe('turnstile', () => {
  const respuesta = (success: boolean) => (async () => Response.json({ success })) as unknown as typeof fetch;

  it('acepta solo si Cloudflare responde success', async () => {
    expect(await verificarTurnstile('s', 'tok', '1.1.1.1', respuesta(true))).toBe(true);
    expect(await verificarTurnstile('s', 'tok', '1.1.1.1', respuesta(false))).toBe(false);
  });

  it('sin token o si falla la red, rechaza', async () => {
    expect(await verificarTurnstile('s', undefined, null, respuesta(true))).toBe(false);
    const caida = (async () => {
      throw new Error('red');
    }) as unknown as typeof fetch;
    expect(await verificarTurnstile('s', 'tok', null, caida)).toBe(false);
  });

  it('solo se omite en local sin secreto; en staging/producción falla cerrado', () => {
    expect(politicaTurnstile({ APP_ENV: 'local' }).modo).toBe('omitir');
    expect(politicaTurnstile({ APP_ENV: 'staging' }).modo).toBe('mal_configurado');
    expect(politicaTurnstile({ APP_ENV: 'production' }).modo).toBe('mal_configurado');
    expect(politicaTurnstile({ APP_ENV: 'production', TURNSTILE_SECRET_KEY: 'x' }).modo).toBe('verificar');
  });
});
