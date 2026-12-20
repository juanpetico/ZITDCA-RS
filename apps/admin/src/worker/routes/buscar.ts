import { asc, clientes, eq, sql, vehiculos } from '@zitdcars/db';
import { normalizarPatente, type BusquedaResponse } from '@zitdcars/shared';
import { Hono } from 'hono';
import { escaparLike } from '../lib/http';
import type { AppEnv } from '../middleware';
import { aVehiculo, conPatentes, filtroClientes } from './clientes';

const MAX = 8;

/**
 * Búsqueda global (barra de búsqueda / Ctrl+K): vehículos por patente y clientes por
 * nombre, teléfono, RUT o patente. Las patentes que empiezan con el texto van primero.
 */
export const buscarRoutes = new Hono<AppEnv>();

buscarRoutes.get('/', async (c) => {
  const q = (c.req.query('q') ?? '').slice(0, 100);
  const vacio: BusquedaResponse = { clientes: [], vehiculos: [] };
  const filtro = filtroClientes(q);
  if (!filtro) return c.json(vacio);

  const db = c.get('db');
  const patente = normalizarPatente(q);
  const autos =
    patente.length >= 2
      ? await db
          .select({ v: vehiculos, cliente: { id: clientes.id, nombre: clientes.nombre, tipo: clientes.tipo, telefono: clientes.telefono } })
          .from(vehiculos)
          .innerJoin(clientes, eq(clientes.id, vehiculos.clienteId))
          .where(sql`${vehiculos.patente} like ${`%${escaparLike(patente)}%`} escape '\\'`)
          .orderBy(sql`instr(${vehiculos.patente}, ${patente})`, asc(vehiculos.patente))
          .limit(MAX)
      : [];

  const filasClientes = await db.select().from(clientes).where(filtro).orderBy(asc(clientes.nombreBusqueda)).limit(MAX);

  const body: BusquedaResponse = {
    vehiculos: autos.map((a) => ({ ...aVehiculo(a.v), cliente: a.cliente })),
    clientes: await conPatentes(db, filasClientes),
  };
  return c.json(body);
});
