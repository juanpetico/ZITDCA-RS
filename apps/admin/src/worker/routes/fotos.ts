import { and, eq, fotos, ordenEventos, ordenes } from '@zitdcars/db';
import { tipoFotoSchema, type TipoFoto } from '@zitdcars/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { nuevoId } from '../auth/crypto';
import { noEncontrado, validarJson } from '../lib/http';
import { extension, tipoImagen } from '../lib/imagen';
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
  const contentType = tipoImagen(bytesFoto);
  const contentTypeMin = tipoImagen(bytesMin);
  if (!contentType || !contentTypeMin) return c.json(invalida('Solo se aceptan fotos JPEG o WebP'), 415);

  const id = nuevoId();
  const r2Key = `ordenes/${ordenId}/${id}.${extension(contentType)}`;
  const r2KeyMiniatura = `ordenes/${ordenId}/${id}_min.${extension(contentTypeMin)}`;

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

/** Cambiar de qué momento es una foto (p. ej. se subió como "Antes" y era "Después"). */
const cambioTipoSchema = z.object({ tipo: z.enum(['recepcion', 'antes', 'despues'], 'Tipo de foto inválido') });

fotosRoutes.patch('/:id', async (c) => {
  const db = c.get('db');
  const v = await validarJson(c, cambioTipoSchema);
  if (!v.ok) return v.res;
  const foto = await db.query.fotos.findFirst({ where: eq(fotos.id, c.req.param('id')) });
  if (!foto) return noEncontrado(c);
  if (foto.tipo !== v.data.tipo) {
    await db.batch([
      db.update(fotos).set({ tipo: v.data.tipo }).where(eq(fotos.id, foto.id)),
      db.insert(ordenEventos).values({
        id: nuevoId(),
        ordenId: foto.ordenId,
        tipo: 'foto',
        texto: `Foto cambiada de ${NOMBRE_TIPO[foto.tipo]} a ${NOMBRE_TIPO[v.data.tipo]}`,
        createdAt: new Date().toISOString(),
      }),
    ]);
  }
  return c.json(await detalleOrden(db, foto.ordenId));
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
