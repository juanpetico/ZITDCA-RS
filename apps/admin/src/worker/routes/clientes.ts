import {
  and,
  asc,
  clientes,
  count,
  eq,
  inArray,
  or,
  ordenes,
  sql,
  vehiculos,
  type ClienteFila,
  type Db,
  type SQL,
  type VehiculoFila,
} from '@zitdcars/db';
import {
  clienteInputSchema,
  normalizarPatente,
  normalizarRut,
  normalizarTexto,
  type Cliente,
  type ClienteDetalle,
  type ClienteListado,
  type Vehiculo,
} from '@zitdcars/shared';
import { Hono } from 'hono';
import { nuevoId } from '../auth/crypto';
import { contiene, enteroQuery, escaparLike, noEncontrado, validarJson } from '../lib/http';
import type { AppEnv } from '../middleware';

export function aCliente(f: ClienteFila): Cliente {
  return {
    id: f.id,
    tipo: f.tipo,
    nombre: f.nombre,
    rut: f.rut,
    telefono: f.telefono,
    email: f.email,
    contactoNombre: f.contactoNombre,
    notas: f.notas,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  };
}

export function aVehiculo(f: VehiculoFila): Vehiculo {
  return {
    id: f.id,
    clienteId: f.clienteId,
    patente: f.patente,
    marca: f.marca,
    modelo: f.modelo,
    anio: f.anio,
    notas: f.notas,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  };
}

/**
 * Condición de búsqueda de clientes por nombre (sin tildes), teléfono, RUT
 * o la patente de alguno de sus vehículos. Null si el texto es muy corto.
 */
export function filtroClientes(q: string): SQL | null {
  const texto = normalizarTexto(q);
  if (texto.length < 2) return null;
  const condiciones: SQL[] = [contiene(clientes.nombreBusqueda, texto)];
  const digitos = q.replace(/\D/g, '');
  if (digitos.length >= 4) condiciones.push(contiene(clientes.telefono, digitos));
  const rut = normalizarRut(q);
  if (rut.length >= 4 && /^\d/.test(rut)) condiciones.push(contiene(clientes.rut, rut));
  const patente = normalizarPatente(q);
  if (patente.length >= 2) {
    condiciones.push(
      sql`exists (select 1 from ${vehiculos} where ${vehiculos.clienteId} = ${clientes.id} and ${vehiculos.patente} like ${`%${escaparLike(patente)}%`} escape '\\')`,
    );
  }
  return or(...condiciones) ?? null;
}

/** Agrega a cada cliente la lista de patentes de sus vehículos. */
export async function conPatentes(db: Db, filas: ClienteFila[]): Promise<ClienteListado[]> {
  if (filas.length === 0) return [];
  const autos = await db
    .select({ clienteId: vehiculos.clienteId, patente: vehiculos.patente })
    .from(vehiculos)
    .where(
      inArray(
        vehiculos.clienteId,
        filas.map((f) => f.id),
      ),
    )
    .orderBy(asc(vehiculos.patente));
  const porCliente = new Map<string, string[]>();
  for (const a of autos) porCliente.set(a.clienteId, [...(porCliente.get(a.clienteId) ?? []), a.patente]);
  return filas.map((f) => ({ ...aCliente(f), patentes: porCliente.get(f.id) ?? [] }));
}

export const clientesRoutes = new Hono<AppEnv>();

/** Listado con búsqueda (`q`), filtro por tipo y paginación simple. */
clientesRoutes.get('/', async (c) => {
  const db = c.get('db');
  const q = c.req.query('q')?.slice(0, 100) ?? '';
  const tipo = c.req.query('tipo');
  const limit = enteroQuery(c.req.query('limit'), 50, 1, 200);
  const offset = enteroQuery(c.req.query('offset'), 0, 0, 100_000);

  const condiciones: SQL[] = [];
  if (tipo === 'persona' || tipo === 'empresa') condiciones.push(eq(clientes.tipo, tipo));
  const filtro = filtroClientes(q);
  if (filtro) condiciones.push(filtro);
  const where = condiciones.length ? and(...condiciones) : undefined;

  const [filas, [totalFila]] = await Promise.all([
    db.select().from(clientes).where(where).orderBy(asc(clientes.nombreBusqueda)).limit(limit).offset(offset),
    db.select({ total: count() }).from(clientes).where(where),
  ]);
  return c.json({ clientes: await conPatentes(db, filas), total: totalFila?.total ?? 0 });
});

clientesRoutes.post('/', async (c) => {
  const v = await validarJson(c, clienteInputSchema);
  if (!v.ok) return v.res;
  const ahora = new Date().toISOString();
  const fila: ClienteFila = {
    id: nuevoId(),
    ...v.data,
    nombreBusqueda: normalizarTexto(v.data.nombre),
    createdAt: ahora,
    updatedAt: ahora,
  };
  await c.get('db').insert(clientes).values(fila);
  const body: ClienteDetalle = { ...aCliente(fila), vehiculos: [] };
  return c.json(body, 201);
});

clientesRoutes.get('/:id', async (c) => {
  const fila = await c.get('db').query.clientes.findFirst({
    where: eq(clientes.id, c.req.param('id')),
    with: { vehiculos: { orderBy: asc(vehiculos.patente) } },
  });
  if (!fila) return noEncontrado(c);
  const body: ClienteDetalle = { ...aCliente(fila), vehiculos: fila.vehiculos.map(aVehiculo) };
  return c.json(body);
});

clientesRoutes.put('/:id', async (c) => {
  const v = await validarJson(c, clienteInputSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  const id = c.req.param('id');
  const [actualizado] = await db
    .update(clientes)
    .set({ ...v.data, nombreBusqueda: normalizarTexto(v.data.nombre), updatedAt: new Date().toISOString() })
    .where(eq(clientes.id, id))
    .returning();
  if (!actualizado) return noEncontrado(c);
  const autos = await db.query.vehiculos.findMany({ where: eq(vehiculos.clienteId, id), orderBy: asc(vehiculos.patente) });
  const body: ClienteDetalle = { ...aCliente(actualizado), vehiculos: autos.map(aVehiculo) };
  return c.json(body);
});

/** Solo se puede borrar un cliente sin vehículos (los vehículos guardan el historial). */
clientesRoutes.delete('/:id', async (c) => {
  const db = c.get('db');
  const id = c.req.param('id');
  const [conAutos] = await db.select({ n: count() }).from(vehiculos).where(eq(vehiculos.clienteId, id));
  if ((conAutos?.n ?? 0) > 0) return c.json({ error: 'cliente_con_vehiculos' }, 409);
  // Puede no tener vehículos (los traspasó) pero sí órdenes antiguas a su nombre.
  if (await db.query.ordenes.findFirst({ columns: { id: true }, where: eq(ordenes.clienteId, id) })) {
    return c.json({ error: 'cliente_con_ordenes' }, 409);
  }
  const borrados = await db.delete(clientes).where(eq(clientes.id, id)).returning({ id: clientes.id });
  if (borrados.length === 0) return noEncontrado(c);
  return c.body(null, 204);
});
