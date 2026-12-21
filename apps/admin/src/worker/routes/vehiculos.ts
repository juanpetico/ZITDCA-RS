import { and, asc, clientes, eq, ne, ordenes, sql, vehiculos, type Db, type VehiculoFila } from '@zitdcars/db';
import { normalizarPatente, vehiculoInputSchema, type VehiculoDetalle } from '@zitdcars/shared';
import { Hono, type Context } from 'hono';
import { nuevoId } from '../auth/crypto';
import { noEncontrado, validarJson } from '../lib/http';
import type { AppEnv } from '../middleware';
import { aVehiculo } from './clientes';

/** Vehículo con los datos básicos de su dueño. */
export async function detalleVehiculo(db: Db, where: ReturnType<typeof eq>): Promise<VehiculoDetalle | null> {
  const fila = await db.query.vehiculos.findFirst({
    where,
    with: { cliente: { columns: { id: true, nombre: true, tipo: true, telefono: true } } },
  });
  if (!fila) return null;
  return { ...aVehiculo(fila), cliente: fila.cliente };
}

async function patenteOcupada(db: Db, patente: string, excepto?: string) {
  return db.query.vehiculos.findFirst({
    columns: { id: true },
    where: excepto ? and(eq(vehiculos.patente, patente), ne(vehiculos.id, excepto)) : eq(vehiculos.patente, patente),
  });
}

const patenteDuplicada = (c: Context<AppEnv>, vehiculoId: string) =>
  c.json({ error: 'patente_duplicada', vehiculoId, campos: { patente: 'Esta patente ya está registrada' } }, 409);

const clienteInexistente = (c: Context<AppEnv>) =>
  c.json({ error: 'datos_invalidos', campos: { clienteId: 'El cliente no existe' } }, 400);

async function existeCliente(db: Db, id: string) {
  return (await db.query.clientes.findFirst({ columns: { id: true }, where: eq(clientes.id, id) })) != null;
}

export const vehiculosRoutes = new Hono<AppEnv>();

vehiculosRoutes.post('/', async (c) => {
  const v = await validarJson(c, vehiculoInputSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  if (!(await existeCliente(db, v.data.clienteId))) return clienteInexistente(c);
  const ocupada = await patenteOcupada(db, v.data.patente);
  if (ocupada) return patenteDuplicada(c, ocupada.id);

  const ahora = new Date().toISOString();
  const fila: VehiculoFila = { id: nuevoId(), ...v.data, createdAt: ahora, updatedAt: ahora };
  await db.insert(vehiculos).values(fila);
  return c.json(await detalleVehiculo(db, eq(vehiculos.id, fila.id)), 201);
});

/** Busca por patente exacta (con o sin guion/punto). La usará la recepción de vehículos. */
vehiculosRoutes.get('/patente/:patente', async (c) => {
  const v = await detalleVehiculo(c.get('db'), eq(vehiculos.patente, normalizarPatente(c.req.param('patente'))));
  return v ? c.json(v) : noEncontrado(c);
});

/** Modelos ya registrados en el taller para una marca (sin distinguir mayúsculas). Alimenta el selector de modelo. */
vehiculosRoutes.get('/modelos', async (c) => {
  const marca = (c.req.query('marca') ?? '').trim().slice(0, 40);
  if (!marca) return c.json({ modelos: [] });
  const filas = await c
    .get('db')
    .selectDistinct({ modelo: vehiculos.modelo })
    .from(vehiculos)
    .where(sql`lower(${vehiculos.marca}) = lower(${marca})`)
    .orderBy(asc(vehiculos.modelo))
    .limit(200);
  return c.json({ modelos: filas.map((f) => f.modelo).filter(Boolean) });
});

vehiculosRoutes.get('/:id', async (c) => {
  const v = await detalleVehiculo(c.get('db'), eq(vehiculos.id, c.req.param('id')));
  return v ? c.json(v) : noEncontrado(c);
});

/** Edita el vehículo. Cambiar `clienteId` lo traspasa a otro dueño (auto vendido). */
vehiculosRoutes.put('/:id', async (c) => {
  const v = await validarJson(c, vehiculoInputSchema);
  if (!v.ok) return v.res;
  const db = c.get('db');
  const id = c.req.param('id');
  if (!(await existeCliente(db, v.data.clienteId))) return clienteInexistente(c);
  const ocupada = await patenteOcupada(db, v.data.patente, id);
  if (ocupada) return patenteDuplicada(c, ocupada.id);

  const [actualizado] = await db
    .update(vehiculos)
    .set({ ...v.data, updatedAt: new Date().toISOString() })
    .where(eq(vehiculos.id, id))
    .returning({ id: vehiculos.id });
  if (!actualizado) return noEncontrado(c);
  return c.json(await detalleVehiculo(db, eq(vehiculos.id, id)));
});

/** Un vehículo con órdenes no se borra: guarda su historial (si se vendió, se traspasa). */
vehiculosRoutes.delete('/:id', async (c) => {
  const db = c.get('db');
  const id = c.req.param('id');
  if (await db.query.ordenes.findFirst({ columns: { id: true }, where: eq(ordenes.vehiculoId, id) })) {
    return c.json({ error: 'vehiculo_con_ordenes' }, 409);
  }
  const borrados = await db.delete(vehiculos).where(eq(vehiculos.id, id)).returning({ id: vehiculos.id });
  return borrados.length ? c.body(null, 204) : noEncontrado(c);
});

/** Lista de vehículos de un cliente (útil para selects). */
vehiculosRoutes.get('/', async (c) => {
  const clienteId = c.req.query('clienteId');
  if (!clienteId) return c.json({ error: 'datos_invalidos', campos: { clienteId: 'Falta clienteId' } }, 400);
  const filas = await c
    .get('db')
    .query.vehiculos.findMany({ where: eq(vehiculos.clienteId, clienteId), orderBy: asc(vehiculos.patente) });
  return c.json({ vehiculos: filas.map(aVehiculo) });
});
