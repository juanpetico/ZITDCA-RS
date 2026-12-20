import { fromBase64, randomBytes, timingSafeEqual, toBase64 } from './crypto';

/**
 * PBKDF2-SHA256 con WebCrypto. 100.000 iteraciones es el máximo que acepta workerd
 * (más falla con NotSupportedError). Argon2/bcrypt en JS gastan demasiada CPU en Workers.
 */
export const PBKDF2_ITERACIONES = 100_000;
const BITS = 256;

export interface PasswordHash {
  hash: string; // base64
  salt: string; // base64, 16 bytes
  iteraciones: number;
}

async function derivar(password: string, salt: Uint8Array<ArrayBuffer>, iteraciones: number) {
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iteraciones }, clave, BITS);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string, iteraciones = PBKDF2_ITERACIONES): Promise<PasswordHash> {
  const salt = randomBytes(16);
  const hash = await derivar(password, salt, iteraciones);
  return { hash: toBase64(hash), salt: toBase64(salt), iteraciones };
}

export async function verifyPassword(password: string, guardado: PasswordHash): Promise<boolean> {
  const esperado = fromBase64(guardado.hash);
  const calculado = await derivar(password, fromBase64(guardado.salt), guardado.iteraciones);
  return timingSafeEqual(calculado, esperado);
}

/**
 * Hash de relleno para cuando el usuario no existe: se calcula igual un PBKDF2 completo
 * para que el tiempo de respuesta no revele si el nombre de usuario es correcto.
 */
export const HASH_RELLENO: PasswordHash = {
  hash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
  iteraciones: PBKDF2_ITERACIONES,
};
