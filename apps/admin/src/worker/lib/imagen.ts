/** Reconoce JPEG o WebP por sus primeros bytes (no se confía en el content-type del navegador). */
export function tipoImagen(buffer: ArrayBuffer): 'image/jpeg' | 'image/webp' | null {
  const bytes = new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  const ascii = (a: number, b: number) => String.fromCharCode(...bytes.subarray(a, b));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export const extension = (tipo: 'image/jpeg' | 'image/webp') => (tipo === 'image/webp' ? 'webp' : 'jpg');
