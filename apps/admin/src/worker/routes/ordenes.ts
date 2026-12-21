import {
  and,
  asc,
  clientes,
  desc,
  eq,
  fotos,
  inArray,
  ne,
  ordenEventos,
  ordenItems,
  ordenes,
  sql,
  vehiculos,
  type Db,
  type OrdenEventoFila,
  type OrdenFila,
  type SQL,
} from '@zitdcars/db';
import {
  ESTADOS_ACTIVOS,
  NIVELES_COMBUSTIBLE,
  NOMBRE_ESTADO,
  estadoOrdenSchema,
  formatearCLP,
  formatearNumeroOrden,
  normalizarPatente,
  notaInputSchema,
  ordenCambiosSchema,
  ordenInputSchema,
  ordenItemInputSchema,
  totalItems,
  type EstadoOrden,
  type OrdenDetalle,
  type OrdenListado,
} from '@zitdcars/shared';
import { Hono } from 'hono';
import { nuevoId } from '../auth/crypto';
import { contiene, noEncontrado, validarJson } from '../lib/http';
import type { AppEnv } from '../middleware';
import { filtroClientes } from './clientes';

type Evento = Pick<OrdenEventoFila, 'tipo' | 'texto'>;

const evento = (ordenId: string, e: Evento) => ({ id: nuevoId(), ordenId, ...e, createdAt: new Date().toISOString() });

/** Otra orden activa que ocupa ese elevador, si la hay. */
async function ocupanteElevador(db: Db, elevador: number, excepto?: string) {
  const condiciones = [eq(ordenes.elevador, elevador), inArray(ordenes.estado, [...ESTADOS_ACTIVOS])];
  if (excepto) condiciones.push(ne(ordenes.id, excepto));
  return (await db.query.ordenes.findFirst({ columns: { id: true, numero: true }, where: and(...condiciones) })) ?? null;
}

/**
 * El panel se pone al día de una vez al final del día, así que un elevador "ocupado" puede ser un dato viejo.
 * No se bloquea: el auto que lo tenía queda sin elevador y se anota en su bitácora.
 */
function bajarDelElevador(db: Db, ocupante: { id: string }, elevador: number, motivo: string) {
  return [
    db
      .update(ordenes)
      .set({ elevador: null, updatedAt: new Date().toISOString() })
      .where(eq(ordenes.id, ocupante.id)),
    db.insert(ordenEventos).values(evento(ocupante.id, { tipo: 'elevador', texto: `Bajado del elevador ${elevador}: ${motivo}` })),
  ];
}

const textoItem = (i: { descripcion: string; cantidad: number; precioUnitario: number }) =>
  `${i.descripcion} (${i.cantidad} × ${formatearCLP(i.precioUnitario)})`;

/** Detalle completo de una orden (ítems, bitácora, fotos, vehículo y cliente). */
export async function detalleOrden(db: Db, id: string): Promise<OrdenDetalle | null> {
  const o = await db.query.ordenes.findFirst({
    where: eq(ordenes.id, id),
    with: {
      vehiculo: { columns: { id: true, patente: true, marca: true, modelo: true, anio: true } },
      cliente: { columns: { id: true, nombre: true, tipo: true, telefono: true } },
      items: { orderBy: asc(ordenItems.createdAt), columns: { ordenId: false } },
      eventos: { orderBy: desc(ordenEventos.createdAt), columns: { ordenId: false } },
      fotos: { orderBy: asc(fotos.createdAt), columns: { id: true, tipo: true, bytes: true, createdAt: true } },
    },
  });
  if (!o) return null;
  return { ...o, total: totalItems(o.items) };
}

export const ordenesRoutes = new Hono<AppEnv>();

/**
 * Listado. `estado`: `activas` (por defecto), `todas` o un estado puntual.
 * Filtros opcionales: `vehiculoId`, `clienteId`, `q` (patente, nombre, teléfono, número).
 */
ordenesRoutes.get('/', async (c) => {
  const db = c.get('db');
  const estado = c.req.query('estado') ?? 'activas';
  const condiciones: SQL[] = [];
  if (estado === 'activas') condiciones.push(inArray(ordenes.estado, [...ESTADOS_ACTIVOS]));
  else if (estado !== 'todas') {
    const e = estadoOrdenSchema.safeParse(estado);
    if (!e.success) return c.json({ error: 'datos_invalidos', campos: { estado: 'Estado no válido' } }, 400);
    condiciones.push(eq(ordenes.estado, e.data));
  }
  const vehiculoId = c.req.query('vehiculoId');
  if (vehiculoId) condiciones.push(eq(ordenes.vehiculoId, vehiculoId));
  const clienteId = c.req.query('clienteId');
  if (clienteId) condiciones.push(eq(ordenes.clienteId, clienteId));

  const q = (c.req.query('q') ?? '').slice(0, 100).trim();
  if (q) {
    const numero = /^(ot-?)?0*(\d{1,6})$/i.exec(q)?.[2];
    const filtro = filtroClientes(q);
    const opciones: SQL[] = [];
    if (numero) opciones.push(eq(ordenes.numero, Number(numero)));
    if (filtro) {
      // filtroClientes ya incluye la patente de los vehículos del cliente; se suma la del vehículo de la orden.
      opciones.push(sql`${ordenes.clienteId} in (select ${clientes.id} from ${clientes} where ${filtro})`);
    }
    const patente = normalizarPatente(q);
    if (patente.length >= 2) opciones.push(contiene(vehiculos.patente, patente));
    if (opciones.length === 0) return c.json({ ordenes: [] });
    condiciones.push(sql`(${sql.join(opciones, sql` or `)})`);
  }

  const limite = estado === 'activas' ? 200 : 100;
  const filas = await db
    .select({
      o: ordenes,
      vehiculo: { id: vehiculos.id, patente: vehiculos.patente, marca: vehiculos.marca, modelo: vehiculos.modelo, anio: vehiculos.anio },
      cliente: { id: clientes.id, nombre: clientes.nombre, tipo: clientes.tipo, telefono: clientes.telefono },
      total: sql<number>`coalesce((select round(sum(${ordenItems.cantidad} * ${ordenItems.precioUnitario})) from ${ordenItems} where ${ordenItems.ordenId} = ${ordenes.id}), 0)`,
    })
    .from(ordenes)
    .innerJoin(vehiculos, eq(vehiculos.id, ordenes.vehiculoId))
    .innerJoin(clientes, eq(clientes.id, ordenes.clienteId))
    .where(condiciones.length ? and(...condiciones) : undefined)
    .orderBy(desc(ordenes.numero))
    .limit(limite);

  const body: OrdenListado[] = filas.map(({ o, vehiculo, cliente, total }) => ({
    id: o.id,
    numero: o.numero,
    estado: o.estado,
    faltaRepuesto: o.faltaRepuesto,
    km: o.km,
    motivoCliente: o.motivoCliente,
    elevador: o.elevador,
    ingresoAt: o.ingresoAt,
    entregaEstimadaAt: o.entregaEstimadaAt,
    entregadoAt: o.entregadoAt,
    vehiculo,
    cliente,
    total: Number(total),
  }));
  return c.json({ ordenes: body });
});

/** Recepción: crea la orden con número correlativo, a nombre del dueño actual del vehículo. */
ordenesRoutes.post('/', async (c) => {
  const v = await validarJson(c, ordenInputSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  const vehiculo = await db.query.vehiculos.findFirst({ columns: { id: true, clienteId: true }, where: eq(vehiculos.id, v.data.vehiculoId) });
  if (!vehiculo) return c.json({ error: 'datos_invalidos', campos: { vehiculoId: 'El vehículo no existe' } }, 400);
  const ocupante = v.data.elevador ? await ocupanteElevador(db, v.data.elevador) : null;

  const id = nuevoId();
  const ahora = new Date().toISOString();
  const detalles = [
    v.data.km != null && `${v.data.km.toLocaleString('es-CL')} km`,
    v.data.combustible != null && `combustible ${NIVELES_COMBUSTIBLE[v.data.combustible]}`,
    v.data.elevador && `elevador ${v.data.elevador}`,
    ocupante && `se bajó la ${formatearNumeroOrden(ocupante.numero)}`,
  ].filter(Boolean);
  await db.batch([
    db.insert(ordenes).values({
      id,
      // Correlativo calculado en la misma sentencia: D1 ejecuta una escritura a la vez.
      numero: sql`(select coalesce(max(numero), 0) + 1 from ordenes)`,
      vehiculoId: vehiculo.id,
      clienteId: vehiculo.clienteId,
      estado: 'recibido',
      km: v.data.km,
      combustible: v.data.combustible,
      motivoCliente: v.data.motivoCliente,
      tiposTrabajo: v.data.tiposTrabajo,
      estadoRecepcion: v.data.estadoRecepcion,
      elevador: v.data.elevador,
      entregaEstimadaAt: v.data.entregaEstimadaAt,
      ingresoAt: ahora,
      createdAt: ahora,
      updatedAt: ahora,
    }),
    db.insert(ordenEventos).values(evento(id, { tipo: 'creada', texto: ['Vehículo recibido', ...detalles].join(' · ') })),
    ...(ocupante && v.data.elevador ? bajarDelElevador(db, ocupante, v.data.elevador, 'lo ocupó un auto recién recibido') : []),
  ]);
  return c.json(await detalleOrden(db, id), 201);
});

ordenesRoutes.get('/:id', async (c) => {
  const o = await detalleOrden(c.get('db'), c.req.param('id'));
  return o ? c.json(o) : noEncontrado(c);
});

/** Cambios parciales: estado, etiqueta, elevador, datos de recepción y notas. Cada cambio queda en la bitácora. */
ordenesRoutes.patch('/:id', async (c) => {
  const v = await validarJson(c, ordenCambiosSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  const id = c.req.param('id');
  const actual = await db.query.ordenes.findFirst({ where: eq(ordenes.id, id) });
  if (!actual) return noEncontrado(c);

  const cambios: Partial<OrdenFila> = {};
  const eventos: Evento[] = [];
  const d = v.data;

  const estadoFinal: EstadoOrden = d.estado ?? actual.estado;
  if (d.estado && d.estado !== actual.estado) {
    cambios.estado = d.estado;
    cambios.entregadoAt = d.estado === 'entregado' ? new Date().toISOString() : null;
    eventos.push({ tipo: 'estado', texto: `${NOMBRE_ESTADO[actual.estado]} → ${NOMBRE_ESTADO[d.estado]}` });
  }
  // Al salir del taller el elevador queda libre. Al pasar a "Listo" también (un auto terminado casi nunca
  // sigue arriba), salvo que el mismo cambio diga otro elevador.
  const sale = !ESTADOS_ACTIVOS.includes(estadoFinal);
  const pasaAListo = d.estado === 'listo' && actual.estado !== 'listo';
  const elevador = sale ? null : d.elevador !== undefined ? d.elevador : pasaAListo ? null : actual.elevador;
  let desplazar: Awaited<ReturnType<typeof ocupanteElevador>> = null;
  if (elevador !== actual.elevador) {
    if (elevador) desplazar = await ocupanteElevador(db, elevador, id);
    cambios.elevador = elevador;
    const texto = elevador ? `Al elevador ${elevador}` : `Bajado del elevador ${actual.elevador}`;
    eventos.push({ tipo: 'elevador', texto: desplazar ? `${texto} (se bajó la ${formatearNumeroOrden(desplazar.numero)})` : texto });
  }
  if (d.faltaRepuesto !== undefined && d.faltaRepuesto !== actual.faltaRepuesto) {
    cambios.faltaRepuesto = d.faltaRepuesto;
    eventos.push({ tipo: 'falta_repuesto', texto: d.faltaRepuesto ? 'Marcado: falta repuesto' : 'Repuesto disponible' });
  }

  const datos: string[] = [];
  if (d.km !== undefined && d.km !== actual.km) {
    cambios.km = d.km;
    datos.push('kilometraje');
  }
  if (d.combustible !== undefined && d.combustible !== actual.combustible) {
    cambios.combustible = d.combustible;
    datos.push('combustible');
  }
  if (d.motivoCliente !== undefined && d.motivoCliente !== actual.motivoCliente) {
    cambios.motivoCliente = d.motivoCliente;
    datos.push('motivo');
  }
  if (d.tiposTrabajo !== undefined && [...d.tiposTrabajo].sort().join() !== [...actual.tiposTrabajo].sort().join()) {
    cambios.tiposTrabajo = d.tiposTrabajo;
    datos.push('tipo de trabajo');
  }
  if (d.estadoRecepcion !== undefined && JSON.stringify(d.estadoRecepcion) !== JSON.stringify(actual.estadoRecepcion)) {
    cambios.estadoRecepcion = d.estadoRecepcion;
    datos.push('estado al recibir');
  }
  if (d.entregaEstimadaAt !== undefined && d.entregaEstimadaAt !== actual.entregaEstimadaAt) {
    cambios.entregaEstimadaAt = d.entregaEstimadaAt;
    datos.push('entrega estimada');
  }
  if (datos.length) eventos.push({ tipo: 'datos', texto: `Actualizado: ${datos.join(', ')}` });
  // Las notas internas se editan seguido: no ensucian la bitácora.
  if (d.notasInternas !== undefined && d.notasInternas !== actual.notasInternas) cambios.notasInternas = d.notasInternas;
  if (d.proximaRevision !== undefined && d.proximaRevision !== actual.proximaRevision) cambios.proximaRevision = d.proximaRevision;

  if (Object.keys(cambios).length > 0) {
    await db.batch([
      db
        .update(ordenes)
        .set({ ...cambios, updatedAt: new Date().toISOString() })
        .where(eq(ordenes.id, id)),
      ...eventos.map((e) => db.insert(ordenEventos).values(evento(id, e))),
      ...(desplazar && elevador ? bajarDelElevador(db, desplazar, elevador, `lo ocupó la ${formatearNumeroOrden(actual.numero)}`) : []),
    ]);
  }
  return c.json(await detalleOrden(db, id));
});

/** Nota escrita a mano en la bitácora. */
ordenesRoutes.post('/:id/notas', async (c) => {
  const v = await validarJson(c, notaInputSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  const id = c.req.param('id');
  if (!(await db.query.ordenes.findFirst({ columns: { id: true }, where: eq(ordenes.id, id) }))) return noEncontrado(c);
  await db.insert(ordenEventos).values(evento(id, { tipo: 'nota', texto: v.data.texto }));
  return c.json(await detalleOrden(db, id), 201);
});

ordenesRoutes.post('/:id/items', async (c) => {
  const v = await validarJson(c, ordenItemInputSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  const id = c.req.param('id');
  if (!(await db.query.ordenes.findFirst({ columns: { id: true }, where: eq(ordenes.id, id) }))) return noEncontrado(c);
  await db.batch([
    db.insert(ordenItems).values({ id: nuevoId(), ordenId: id, ...v.data, createdAt: new Date().toISOString() }),
    db.insert(ordenEventos).values(evento(id, { tipo: 'item', texto: `Ítem agregado: ${textoItem(v.data)}` })),
  ]);
  return c.json(await detalleOrden(db, id), 201);
});

ordenesRoutes.put('/:id/items/:itemId', async (c) => {
  const v = await validarJson(c, ordenItemInputSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  const { id, itemId } = c.req.param();
  const where = and(eq(ordenItems.id, itemId), eq(ordenItems.ordenId, id));
  if (!(await db.query.ordenItems.findFirst({ columns: { id: true }, where }))) return noEncontrado(c);
  await db.batch([
    db.update(ordenItems).set(v.data).where(where),
    db.insert(ordenEventos).values(evento(id, { tipo: 'item', texto: `Ítem editado: ${textoItem(v.data)}` })),
  ]);
  return c.json(await detalleOrden(db, id));
});

ordenesRoutes.delete('/:id/items/:itemId', async (c) => {
  const db = c.get('db');
  const { id, itemId } = c.req.param();
  const where = and(eq(ordenItems.id, itemId), eq(ordenItems.ordenId, id));
  const item = await db.query.ordenItems.findFirst({ where });
  if (!item) return noEncontrado(c);
  await db.batch([
    db.delete(ordenItems).where(where),
    db.insert(ordenEventos).values(evento(id, { tipo: 'item', texto: `Ítem quitado: ${textoItem(item)}` })),
  ]);
  return c.json(await detalleOrden(db, id));
});
