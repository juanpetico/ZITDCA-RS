import {
  and,
  aprobaciones,
  asc,
  clientes,
  desc,
  eq,
  inArray,
  ordenEventos,
  ordenItems,
  ordenes,
  presupuestoItems,
  presupuestos,
  sql,
  vehiculos,
  type BatchItem,
  type Db,
  type PresupuestoFila,
  type PresupuestoItemFila,
  type SQL,
} from '@zitdcars/db';
import {
  DIAS_LINK,
  NOMBRE_MEDIO,
  PRESUPUESTO_ABIERTO,
  decisionManualSchema,
  formatearCLP,
  formatearNumeroPresupuesto,
  normalizarPatente,
  ordenItemInputSchema,
  presupuestoCambiosSchema,
  presupuestoInputSchema,
  totalItems,
  type Decision,
  type Medio,
  type PresupuestoDetalle,
  type PresupuestoListado,
} from '@zitdcars/shared';
import { Hono, type Context } from 'hono';
import { nuevoId, randomToken, sha256Hex } from '../auth/crypto';
import { contiene, noEncontrado, validarJson } from '../lib/http';
import { extension, tipoImagen } from '../lib/imagen';
import type { AppEnv } from '../middleware';
import { filtroClientes } from './clientes';

const DIA = 24 * 60 * 60 * 1000;

type PresupuestoConItems = PresupuestoFila & { items: PresupuestoItemFila[] };

const eventoOrden = (ordenId: string, texto: string, tipo: 'presupuesto' | 'estado' = 'presupuesto') => ({
  id: nuevoId(),
  ordenId,
  tipo,
  texto,
  createdAt: new Date().toISOString(),
});

export const cerrado = (c: Context<AppEnv>) => c.json({ error: 'presupuesto_decidido' }, 409);

const totalAprobado = (items: PresupuestoItemFila[]) => totalItems(items.filter((i) => i.aprobado));

export async function detallePresupuesto(db: Db, id: string): Promise<PresupuestoDetalle | null> {
  const p = await db.query.presupuestos.findFirst({
    where: eq(presupuestos.id, id),
    with: {
      cliente: { columns: { id: true, nombre: true, tipo: true, telefono: true } },
      vehiculo: { columns: { id: true, patente: true, marca: true, modelo: true, anio: true } },
      orden: { columns: { numero: true } },
      items: { orderBy: asc(presupuestoItems.createdAt) },
      aprobaciones: { orderBy: desc(aprobaciones.createdAt) },
    },
  });
  if (!p) return null;
  const vigente = p.tokenHash && p.tokenExpiraAt && Date.parse(p.tokenExpiraAt) > Date.now();
  return {
    id: p.id,
    numero: p.numero,
    estado: p.estado,
    ordenId: p.ordenId,
    ordenNumero: p.orden?.numero ?? null,
    cliente: p.cliente,
    vehiculo: p.vehiculo ?? null,
    total: totalItems(p.items),
    totalAprobado: totalAprobado(p.items),
    items: p.items.length,
    enviadoAt: p.enviadoAt,
    decididoAt: p.decididoAt,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    notas: p.notas,
    linkExpiraAt: vigente ? p.tokenExpiraAt : null,
    itemsDetalle: p.items.map(({ presupuestoId: _, ...i }) => i),
    aprobaciones: p.aprobaciones.map(({ respaldoR2Key, presupuestoId: _, userAgent: __, ...a }) => ({
      ...a,
      tieneRespaldo: respaldoR2Key != null,
    })),
  };
}

/**
 * Aplica la decisión del cliente (por el link o registrada a mano):
 * marca los ítems, cierra el presupuesto, guarda la aprobación y, si viene de una orden,
 * pasa los ítems aprobados a la orden y la deja "En reparación". Todo en un batch.
 */
export async function aplicarDecision(
  db: Db,
  p: PresupuestoConItems,
  d: { decision: Decision; itemsAprobados: string[]; medio: Medio; fecha: string; nota: string | null; userAgent: string | null },
): Promise<{ error: string; campos?: Record<string, string> } | null> {
  if (p.items.length === 0) return { error: 'presupuesto_vacio' };
  const ids = new Set(p.items.map((i) => i.id));
  let aprobados: Set<string>;
  if (d.decision === 'aprobado') aprobados = ids;
  else if (d.decision === 'rechazado') aprobados = new Set();
  else {
    aprobados = new Set(d.itemsAprobados.filter((i) => ids.has(i)));
    if (aprobados.size === 0) return { error: 'datos_invalidos', campos: { itemsAprobados: 'Elige al menos un ítem' } };
  }
  // Una "parcial" con todo marcado es una aprobación completa.
  const decision: Decision = d.decision === 'aprobado_parcial' && aprobados.size === ids.size ? 'aprobado' : d.decision;
  const ahora = new Date().toISOString();
  const listaAprobados = [...aprobados];
  const rechazados = p.items.filter((i) => !aprobados.has(i.id)).map((i) => i.id);

  const sentencias: BatchItem<'sqlite'>[] = [
    ...(listaAprobados.length ? [db.update(presupuestoItems).set({ aprobado: true }).where(inArray(presupuestoItems.id, listaAprobados))] : []),
    ...(rechazados.length ? [db.update(presupuestoItems).set({ aprobado: false }).where(inArray(presupuestoItems.id, rechazados))] : []),
    db.update(presupuestos).set({ estado: decision, decididoAt: ahora, updatedAt: ahora }).where(eq(presupuestos.id, p.id)),
    db.insert(aprobaciones).values({
      id: nuevoId(),
      presupuestoId: p.id,
      decision,
      medio: d.medio,
      fecha: d.fecha,
      nota: d.nota,
      userAgent: d.userAgent?.slice(0, 300) ?? null,
      createdAt: ahora,
    }),
  ];

  if (p.ordenId) {
    const orden = await db.query.ordenes.findFirst({ columns: { id: true, estado: true }, where: eq(ordenes.id, p.ordenId) });
    if (orden) {
      const nombre = formatearNumeroPresupuesto(p.numero);
      const medio = NOMBRE_MEDIO[d.medio].toLowerCase();
      const items = p.items.filter((i) => aprobados.has(i.id));
      if (decision === 'rechazado') {
        sentencias.push(db.insert(ordenEventos).values(eventoOrden(orden.id, `${nombre} rechazado (${medio})`)));
      } else {
        sentencias.push(
          db.insert(ordenItems).values(
            items.map((i) => ({
              id: nuevoId(),
              ordenId: orden.id,
              tipo: i.tipo,
              descripcion: i.descripcion,
              cantidad: i.cantidad,
              precioUnitario: i.precioUnitario,
              createdAt: ahora,
            })),
          ),
          db.insert(ordenEventos).values(
            eventoOrden(
              orden.id,
              `${nombre} aprobado (${medio}): ${items.length} de ${p.items.length} ítems, ${formatearCLP(totalItems(items))}`,
            ),
          ),
        );
        if (orden.estado === 'recibido' || orden.estado === 'presupuesto') {
          sentencias.push(
            db.update(ordenes).set({ estado: 'en_reparacion', updatedAt: ahora }).where(eq(ordenes.id, orden.id)),
            db
              .insert(ordenEventos)
              .values(eventoOrden(orden.id, `${orden.estado === 'recibido' ? 'Recibido' : 'Presupuesto'} → En reparación`, 'estado')),
          );
        }
      }
    }
  }
  await db.batch(sentencias as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
  return null;
}

async function cargar(db: Db, id: string): Promise<PresupuestoConItems | undefined> {
  return db.query.presupuestos.findFirst({ where: eq(presupuestos.id, id), with: { items: true } });
}

export const presupuestosRoutes = new Hono<AppEnv>();

/** `estado`: pendientes (borrador/enviado, por defecto), respondidos, todos. Filtros: ordenId, clienteId, q. */
presupuestosRoutes.get('/', async (c) => {
  const db = c.get('db');
  const estado = c.req.query('estado') ?? 'pendientes';
  const condiciones: SQL[] = [];
  if (estado === 'pendientes') condiciones.push(inArray(presupuestos.estado, [...PRESUPUESTO_ABIERTO]));
  else if (estado === 'respondidos') condiciones.push(inArray(presupuestos.estado, ['aprobado', 'aprobado_parcial', 'rechazado']));
  else if (estado !== 'todos') return c.json({ error: 'datos_invalidos', campos: { estado: 'Estado no válido' } }, 400);
  const ordenId = c.req.query('ordenId');
  if (ordenId) condiciones.push(eq(presupuestos.ordenId, ordenId));
  const clienteId = c.req.query('clienteId');
  if (clienteId) condiciones.push(eq(presupuestos.clienteId, clienteId));

  const q = (c.req.query('q') ?? '').slice(0, 100).trim();
  if (q) {
    const opciones: SQL[] = [];
    const numero = /^(p-?)?0*(\d{1,6})$/i.exec(q)?.[2];
    if (numero) opciones.push(eq(presupuestos.numero, Number(numero)));
    const filtro = filtroClientes(q);
    if (filtro) opciones.push(sql`${presupuestos.clienteId} in (select ${clientes.id} from ${clientes} where ${filtro})`);
    const patente = normalizarPatente(q);
    if (patente.length >= 2) opciones.push(contiene(vehiculos.patente, patente));
    if (opciones.length === 0) return c.json({ presupuestos: [] });
    condiciones.push(sql`(${sql.join(opciones, sql` or `)})`);
  }

  const filas = await db
    .select({
      p: presupuestos,
      cliente: { id: clientes.id, nombre: clientes.nombre, tipo: clientes.tipo, telefono: clientes.telefono },
      vehiculo: { id: vehiculos.id, patente: vehiculos.patente, marca: vehiculos.marca, modelo: vehiculos.modelo, anio: vehiculos.anio },
      ordenNumero: ordenes.numero,
      total: sql<number>`coalesce((select round(sum(${presupuestoItems.cantidad} * ${presupuestoItems.precioUnitario})) from ${presupuestoItems} where ${presupuestoItems.presupuestoId} = ${presupuestos.id}), 0)`,
      totalAprobado: sql<number>`coalesce((select round(sum(${presupuestoItems.cantidad} * ${presupuestoItems.precioUnitario})) from ${presupuestoItems} where ${presupuestoItems.presupuestoId} = ${presupuestos.id} and ${presupuestoItems.aprobado} = 1), 0)`,
      items: sql<number>`(select count(*) from ${presupuestoItems} where ${presupuestoItems.presupuestoId} = ${presupuestos.id})`,
    })
    .from(presupuestos)
    .innerJoin(clientes, eq(clientes.id, presupuestos.clienteId))
    .leftJoin(vehiculos, eq(vehiculos.id, presupuestos.vehiculoId))
    .leftJoin(ordenes, eq(ordenes.id, presupuestos.ordenId))
    .where(condiciones.length ? and(...condiciones) : undefined)
    .orderBy(desc(presupuestos.numero))
    .limit(200);

  const body: PresupuestoListado[] = filas.map((f) => ({
    id: f.p.id,
    numero: f.p.numero,
    estado: f.p.estado,
    ordenId: f.p.ordenId,
    ordenNumero: f.ordenNumero,
    cliente: f.cliente,
    vehiculo: f.vehiculo?.id ? f.vehiculo : null,
    total: Number(f.total),
    totalAprobado: Number(f.totalAprobado),
    items: Number(f.items),
    enviadoAt: f.p.enviadoAt,
    decididoAt: f.p.decididoAt,
    createdAt: f.p.createdAt,
  }));
  return c.json({ presupuestos: body });
});

/** Crea el presupuesto (con sus ítems, si vienen). Desde una orden toma su cliente y vehículo, y la pasa a "Presupuesto" si recién se recibió. */
presupuestosRoutes.post('/', async (c) => {
  const v = await validarJson(c, presupuestoInputSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  let { clienteId, vehiculoId } = v.data;
  const { ordenId } = v.data;
  let ordenEstado: string | null = null;

  if (ordenId) {
    const orden = await db.query.ordenes.findFirst({ where: eq(ordenes.id, ordenId) });
    if (!orden) return c.json({ error: 'datos_invalidos', campos: { ordenId: 'La orden no existe' } }, 400);
    clienteId = orden.clienteId;
    vehiculoId = orden.vehiculoId;
    ordenEstado = orden.estado;
  } else if (vehiculoId) {
    const vehiculo = await db.query.vehiculos.findFirst({ where: eq(vehiculos.id, vehiculoId) });
    if (!vehiculo) return c.json({ error: 'datos_invalidos', campos: { vehiculoId: 'El vehículo no existe' } }, 400);
    clienteId = vehiculo.clienteId;
  } else if (!(await db.query.clientes.findFirst({ columns: { id: true }, where: eq(clientes.id, clienteId!) }))) {
    return c.json({ error: 'datos_invalidos', campos: { clienteId: 'El cliente no existe' } }, 400);
  }

  const id = nuevoId();
  const ahora = new Date().toISOString();
  const insertar = db.insert(presupuestos).values({
    id,
    numero: sql`(select coalesce(max(numero), 0) + 1 from presupuestos)`,
    clienteId: clienteId!,
    vehiculoId: vehiculoId ?? null,
    ordenId: ordenId ?? null,
    notas: v.data.notas,
    createdAt: ahora,
    updatedAt: ahora,
  });
  await db.batch([
    insertar,
    ...v.data.items.map((i) => db.insert(presupuestoItems).values({ id: nuevoId(), presupuestoId: id, ...i, createdAt: ahora })),
  ]);
  if (ordenId) {
    const p = await db.query.presupuestos.findFirst({ columns: { numero: true }, where: eq(presupuestos.id, id) });
    const nombre = formatearNumeroPresupuesto(p!.numero);
    await db.batch([
      db.insert(ordenEventos).values(eventoOrden(ordenId, `${nombre} creado`)),
      ...(ordenEstado === 'recibido'
        ? [
            db.update(ordenes).set({ estado: 'presupuesto', updatedAt: ahora }).where(eq(ordenes.id, ordenId)),
            db.insert(ordenEventos).values(eventoOrden(ordenId, 'Recibido → Presupuesto', 'estado')),
          ]
        : []),
    ]);
  }
  return c.json(await detallePresupuesto(db, id), 201);
});

presupuestosRoutes.get('/:id', async (c) => {
  const p = await detallePresupuesto(c.get('db'), c.req.param('id'));
  return p ? c.json(p) : noEncontrado(c);
});

presupuestosRoutes.patch('/:id', async (c) => {
  const v = await validarJson(c, presupuestoCambiosSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  const p = await cargar(db, c.req.param('id'));
  if (!p) return noEncontrado(c);
  if (!PRESUPUESTO_ABIERTO.includes(p.estado)) return cerrado(c);
  await db.update(presupuestos).set({ notas: v.data.notas, updatedAt: new Date().toISOString() }).where(eq(presupuestos.id, p.id));
  return c.json(await detallePresupuesto(db, p.id));
});

/** Solo un borrador (nunca enviado) se puede borrar. */
presupuestosRoutes.delete('/:id', async (c) => {
  const db = c.get('db');
  const p = await cargar(db, c.req.param('id'));
  if (!p) return noEncontrado(c);
  if (p.estado !== 'borrador') return c.json({ error: 'presupuesto_enviado' }, 409);
  await db.batch([
    db.delete(presupuestos).where(eq(presupuestos.id, p.id)),
    ...(p.ordenId ? [db.insert(ordenEventos).values(eventoOrden(p.ordenId, `${formatearNumeroPresupuesto(p.numero)} borrado`))] : []),
  ]);
  return c.body(null, 204);
});

presupuestosRoutes.post('/:id/items', async (c) => {
  const v = await validarJson(c, ordenItemInputSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  const p = await cargar(db, c.req.param('id'));
  if (!p) return noEncontrado(c);
  if (!PRESUPUESTO_ABIERTO.includes(p.estado)) return cerrado(c);
  const ahora = new Date().toISOString();
  await db.batch([
    db.insert(presupuestoItems).values({ id: nuevoId(), presupuestoId: p.id, ...v.data, createdAt: ahora }),
    db.update(presupuestos).set({ updatedAt: ahora }).where(eq(presupuestos.id, p.id)),
  ]);
  return c.json(await detallePresupuesto(db, p.id), 201);
});

presupuestosRoutes.put('/:id/items/:itemId', async (c) => {
  const v = await validarJson(c, ordenItemInputSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  const p = await cargar(db, c.req.param('id'));
  if (!p) return noEncontrado(c);
  if (!PRESUPUESTO_ABIERTO.includes(p.estado)) return cerrado(c);
  const itemId = c.req.param('itemId');
  if (!p.items.some((i) => i.id === itemId)) return noEncontrado(c);
  await db.update(presupuestoItems).set(v.data).where(eq(presupuestoItems.id, itemId));
  return c.json(await detallePresupuesto(db, p.id));
});

presupuestosRoutes.delete('/:id/items/:itemId', async (c) => {
  const db = c.get('db');
  const p = await cargar(db, c.req.param('id'));
  if (!p) return noEncontrado(c);
  if (!PRESUPUESTO_ABIERTO.includes(p.estado)) return cerrado(c);
  const itemId = c.req.param('itemId');
  if (!p.items.some((i) => i.id === itemId)) return noEncontrado(c);
  await db.delete(presupuestoItems).where(and(eq(presupuestoItems.id, itemId), eq(presupuestoItems.presupuestoId, p.id)));
  return c.json(await detallePresupuesto(db, p.id));
});

/**
 * Genera el link público (y anula el anterior). El token solo se devuelve aquí:
 * en la base queda su hash, así que para reenviarlo más tarde se genera otro.
 */
presupuestosRoutes.post('/:id/enlace', async (c) => {
  const db = c.get('db');
  const p = await cargar(db, c.req.param('id'));
  if (!p) return noEncontrado(c);
  if (!PRESUPUESTO_ABIERTO.includes(p.estado)) return cerrado(c);
  if (p.items.length === 0) return c.json({ error: 'presupuesto_vacio' }, 409);
  const token = randomToken(16); // 128 bits
  const ahora = new Date();
  const expiraAt = new Date(ahora.getTime() + DIAS_LINK * DIA).toISOString();
  await db.batch([
    db
      .update(presupuestos)
      .set({
        tokenHash: await sha256Hex(token),
        tokenExpiraAt: expiraAt,
        estado: 'enviado',
        enviadoAt: ahora.toISOString(),
        updatedAt: ahora.toISOString(),
      })
      .where(eq(presupuestos.id, p.id)),
    ...(p.ordenId ? [db.insert(ordenEventos).values(eventoOrden(p.ordenId, `${formatearNumeroPresupuesto(p.numero)} enviado (link)`))] : []),
  ]);
  return c.json({ token, expiraAt }, 201);
});

presupuestosRoutes.delete('/:id/enlace', async (c) => {
  const db = c.get('db');
  const id = c.req.param('id');
  const filas = await db
    .update(presupuestos)
    .set({ tokenHash: null, tokenExpiraAt: null, updatedAt: new Date().toISOString() })
    .where(eq(presupuestos.id, id))
    .returning({ id: presupuestos.id });
  if (filas.length === 0) return noEncontrado(c);
  return c.json(await detallePresupuesto(db, id));
});

/** Decisión registrada a mano (en persona, llamada o WhatsApp). */
presupuestosRoutes.post('/:id/decision', async (c) => {
  const v = await validarJson(c, decisionManualSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  const p = await cargar(db, c.req.param('id'));
  if (!p) return noEncontrado(c);
  if (!PRESUPUESTO_ABIERTO.includes(p.estado)) return cerrado(c);
  const error = await aplicarDecision(db, p, {
    ...v.data,
    fecha: v.data.fecha ? new Date(v.data.fecha).toISOString() : new Date().toISOString(),
    userAgent: null,
  });
  if (error) return c.json(error, error.error === 'datos_invalidos' ? 400 : 409);
  return c.json(await detallePresupuesto(db, p.id));
});

/** Respaldo de una decisión manual: foto del papel firmado o firma en pantalla (JPEG/WebP). */
presupuestosRoutes.post('/:id/aprobaciones/:aprobacionId/respaldo', async (c) => {
  const db = c.get('db');
  const { id, aprobacionId } = c.req.param();
  const aprobacion = await db.query.aprobaciones.findFirst({
    where: and(eq(aprobaciones.id, aprobacionId), eq(aprobaciones.presupuestoId, id)),
  });
  if (!aprobacion) return noEncontrado(c);
  let archivo: File | string | null;
  try {
    archivo = (await c.req.formData()).get('respaldo');
  } catch {
    archivo = null;
  }
  if (!(archivo instanceof File)) return c.json({ error: 'datos_invalidos', campos: { respaldo: 'Falta la imagen' } }, 400);
  if (archivo.size > 4 * 1024 * 1024) return c.json({ error: 'datos_invalidos', campos: { respaldo: 'Imagen demasiado grande' } }, 413);
  const bytes = await archivo.arrayBuffer();
  const tipo = tipoImagen(bytes);
  if (!tipo) return c.json({ error: 'datos_invalidos', campos: { respaldo: 'Solo JPEG o WebP' } }, 415);
  const key = `presupuestos/${id}/${aprobacionId}.${extension(tipo)}`;
  await c.env.FOTOS.put(key, bytes, { httpMetadata: { contentType: tipo } });
  if (aprobacion.respaldoR2Key && aprobacion.respaldoR2Key !== key) await c.env.FOTOS.delete(aprobacion.respaldoR2Key);
  await db.update(aprobaciones).set({ respaldoR2Key: key }).where(eq(aprobaciones.id, aprobacionId));
  return c.json(await detallePresupuesto(db, id), 201);
});

presupuestosRoutes.get('/:id/aprobaciones/:aprobacionId/respaldo', async (c) => {
  const { id, aprobacionId } = c.req.param();
  const aprobacion = await c.get('db').query.aprobaciones.findFirst({
    where: and(eq(aprobaciones.id, aprobacionId), eq(aprobaciones.presupuestoId, id)),
  });
  if (!aprobacion?.respaldoR2Key) return noEncontrado(c);
  const objeto = await c.env.FOTOS.get(aprobacion.respaldoR2Key);
  if (!objeto) return noEncontrado(c);
  return c.body(objeto.body, 200, {
    'Content-Type': objeto.httpMetadata?.contentType ?? 'image/jpeg',
    'Cache-Control': 'private, max-age=3600',
  });
});
