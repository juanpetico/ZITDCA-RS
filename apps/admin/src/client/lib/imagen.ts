/**
 * Compresión de fotos en el navegador antes de subirlas (PLAN-ADMIN.md: máx. ~1600 px, WebP/JPEG).
 * Una foto de celular de 4–8 MB queda en ~200–400 KB, y la miniatura en ~20 KB.
 */

const LADO_FOTO = 1600;
const LADO_MINIATURA = 400;

async function aBlob(canvas: HTMLCanvasElement, calidad: number): Promise<Blob> {
  const intentar = (tipo: string) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, tipo, calidad));
  // Safari no codifica WebP: devuelve PNG. En ese caso se usa JPEG.
  const webp = await intentar('image/webp');
  if (webp?.type === 'image/webp') return webp;
  const jpeg = await intentar('image/jpeg');
  if (!jpeg) throw new Error('No se pudo comprimir la foto');
  return jpeg;
}

function redimensionar(img: ImageBitmap, lado: number): HTMLCanvasElement {
  const escala = Math.min(1, lado / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * escala);
  canvas.height = Math.round(img.height * escala);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function comprimirFoto(archivo: File): Promise<{ foto: Blob; miniatura: Blob }> {
  // imageOrientation respeta la rotación EXIF de las fotos del celular. Los metadatos (GPS) se pierden al redibujar.
  const img = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  try {
    const [foto, miniatura] = await Promise.all([aBlob(redimensionar(img, LADO_FOTO), 0.8), aBlob(redimensionar(img, LADO_MINIATURA), 0.7)]);
    return { foto, miniatura };
  } finally {
    img.close();
  }
}
