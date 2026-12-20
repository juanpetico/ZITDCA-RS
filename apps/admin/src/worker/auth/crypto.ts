// Utilidades criptográficas sobre WebCrypto. Funcionan igual en el Worker y en Node ≥ 22
// (lo usa también scripts/set-user.ts), por eso no dependen de APIs exclusivas de workerd.

const encoder = new TextEncoder();

export function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n));
}

export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Token aleatorio para cookies y links públicos (por defecto 32 bytes = 256 bits). */
export function randomToken(bytes = 32): string {
  return toBase64Url(randomBytes(bytes));
}

export async function sha256Hex(valor: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(valor)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Comparación en tiempo constante (no corta en el primer byte distinto). */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** ULID: 48 bits de tiempo (ms) + 80 bits aleatorios, en base32 de Crockford. Ordenable por fecha. */
export function nuevoId(ahora = Date.now()): string {
  let tiempo = '';
  let t = ahora;
  for (let i = 0; i < 10; i++) {
    tiempo = CROCKFORD[t % 32] + tiempo;
    t = Math.floor(t / 32);
  }
  let azar = '';
  for (const b of randomBytes(16)) azar += CROCKFORD[b % 32];
  return tiempo + azar;
}
