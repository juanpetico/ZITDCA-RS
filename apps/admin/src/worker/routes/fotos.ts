import { and, eq, fotos, ordenEventos, ordenes } from '@zitdcars/db';
import { tipoFotoSchema, type TipoFoto } from '@zitdcars/shared';
import { Hono } from 'hono';
import { nuevoId } from '../auth/crypto';
import { noEncontrado } from '../lib/http';
import type { AppEnv } from '../middleware';
import { detalleOrden } from './ordenes';

/**
 * Fotos de las órdenes en R2 (bucket privado). Se suben y se sirven a través del Worker,
 * siempre con sesión: así no hacen falta credenciales S3 ni URLs firmadas, y funciona
 * igual con la R2 local de Miniflare.
 */

const MAX_FOTO = 4 * 1024 * 1024;
const MAX_MINIATURA = 512 * 1024;
const NOMBRE_TIPO: Record<TipoFoto, string> = { recepcion: 'recepción', antes: 'antes', despues: 'después', respaldo: 'respaldo' };

/** Reconoce JPEG o WebP por sus primeros bytes (no se confía en el content-type del navegador). */
function tipoImagen(bytes: Uint8Array): 'image/jpeg' | 'image/webp' | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  const ascii = (a: number, b: number) => String.fromCharCode(...bytes.subarray(a, b));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

const invalida = (mensaje: string) => ({ error: 'datos_invalidos', campos: { foto: mensaje } });

/** POST /api/ordenes/:id/fotos — multipart con `foto`, `miniatura` y `tipo`. */
export const subirFotosRoutes = new Hono<AppEnv>();

subirFotosRoutes.post('/:id/fotos', async (c) => {
  const db = c.get('db');
  const ordenId = c.req.param('id');
  if (!(await db.query.ordenes.findFirst({ columns: { id: true }, where: eq(ordenes.id, ordenId) }))) return noEncontrado(c);

  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    return c.json(invalida('Envía la foto como formulario'), 400);
  }
  const foto = form.get('foto');
  const miniatura = form.get('miniatura');
  const tipo = tipoFotoSchema.safeParse(form.get('tipo') ?? 'recepcion');
  if (!(foto instanceof File) || !(miniatura instanceof File)) return c.json(invalida('Falta la foto'), 400);
  if (!tipo.success) return c.json(invalida('Tipo de foto no válido'), 400);
  if (foto.size > MAX_FOTO || miniatura.size > MAX_MINIATURA) return c.json(invalida('La foto es demasiado grande'), 413);

  const [bytesFoto, bytesMin] = await Promise.all([foto.arrayBuffer(), miniatura.arrayBuffer()]);
  const contentType = tipoImagen(new Uint8Array(bytesFoto, 0, Math.min(16, bytesFoto.byteLength)));
  const contentTypeMin = tipoImagen(new Uint8Array(bytesMin, 0, Math.min(16, bytesMin.byteLength)));
  if (!contentType || !contentTypeMin) return c.json(invalida('Solo se aceptan fotos JPEG o WebP'), 415);

  const id = nuevoId();
  const ext = contentType === 'image/webp' ? 'webp' : 'jpg';
  const extMin = contentTypeMin === 'image/webp' ? 'webp' : 'jpg';
  const r2Key = `ordenes/${ordenId}/${id}.${ext}`;
  const r2KeyMiniatura = `ordenes/${ordenId}/${id}_min.${extMin}`;

  await Promise.all([
    c.env.FOTOS.put(r2Key, bytesFoto, { httpMetadata: { contentType } }),
    c.env.FOTOS.put(r2KeyMiniatura, bytesMin, { httpMetadata: { contentType: contentTypeMin } }),
  ]);
  const ahora = new Date().toISOString();
  try {
    await db.batch([
      db.insert(fotos).values({
        id,
        ordenId,
        tipo: tipo.data,
        r2Key,
        r2KeyMiniatura,
        contentType,
        bytes: bytesFoto.byteLength,
        createdAt: ahora,
      }),
      db
        .insert(ordenEventos)
        .values({ id: nuevoId(), ordenId, tipo: 'foto', texto: `Foto agregada (${NOMBRE_TIPO[tipo.data]})`, createdAt: ahora }),
    ]);
  } catch (e) {
    // Sin fila en D1 los objetos quedarían huérfanos en R2.
    await c.env.FOTOS.delete([r2Key, r2KeyMiniatura]);
    throw e;
  }
  return c.json(await detalleOrden(db, ordenId), 201);
});

/** GET /api/fotos/:id (?min=1 para la miniatura) y DELETE /api/fotos/:id */
export const fotosRoutes = new Hono<AppEnv>();

fotosRoutes.get('/:id', async (c) => {
  const foto = await c.get('db').query.fotos.findFirst({ where: eq(fotos.id, c.req.param('id')) });
  if (!foto) return noEncontrado(c);
  const objeto = await c.env.FOTOS.get(c.req.query('min') ? foto.r2KeyMiniatura : foto.r2Key);
  if (!objeto) return noEncontrado(c);
  return c.body(objeto.body, 200, {
    'Content-Type': objeto.httpMetadata?.contentType ?? foto.contentType,
    // La foto no cambia nunca (id nuevo por foto) y solo la ve quien tiene sesión.
    'Cache-Control': 'private, max-age=31536000, immutable',
    'Content-Disposition': 'inline',
  });
});

fotosRoutes.delete('/:id', async (c) => {
  const db = c.get('db');
  const foto = await db.query.fotos.findFirst({ where: eq(fotos.id, c.req.param('id')) });
  if (!foto) return noEncontrado(c);
  await db.batch([
    db.delete(fotos).where(and(eq(fotos.id, foto.id))),
    db.insert(ordenEventos).values({
      id: nuevoId(),
      ordenId: foto.ordenId,
      tipo: 'foto',
      texto: `Foto borrada (${NOMBRE_TIPO[foto.tipo]})`,
      createdAt: new Date().toISOString(),
    }),
  ]);
  await c.env.FOTOS.delete([foto.r2Key, foto.r2KeyMiniatura]);
  return c.json(await detalleOrden(db, foto.ordenId));
});
