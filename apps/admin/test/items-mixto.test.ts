import type { ClienteDetalle, OrdenDetalle, PresupuestoDetalle, VehiculoDetalle } from '@zitdcars/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, cookieDe, crearUsuario, login } from './helpers';

let cookie: string;
let clienteId: string;
let vehiculoId: string;

const json = async <T>(res: Response) => (await res.json()) as T;
const post = (path: string, body: unknown) => api(path, { method: 'POST', cookie, body });

const mixto = { tipo: 'mixto', descripcion: 'Cambio de pastillas delanteras (incluye pastillas)', cantidad: 1, precioUnitario: 65000 };

beforeAll(async () => {
  await crearUsuario();
  cookie = cookieDe(await login('10.8.0.1'));
  clienteId = (await json<ClienteDetalle>(await post('/api/clientes', { tipo: 'persona', nombre: 'Pablo Rojas', telefono: '955556666' }))).id;
  vehiculoId = (await json<VehiculoDetalle>(await post('/api/vehiculos', { clienteId, patente: 'MIXT01', marca: 'Nissan', modelo: 'Versa' }))).id;
});

describe('ítem "mano de obra y repuesto" (mixto)', () => {
  it('se agrega a una orden y suma al total', async () => {
    const o = await json<OrdenDetalle>(await post('/api/ordenes', { vehiculoId, motivoCliente: 'Frenos' }));
    const res = await post(`/api/ordenes/${o.id}/items`, mixto);
    expect(res.status).toBeLessThan(300);
    const conItem = await json<OrdenDetalle>(res);
    expect(conItem.items[0]).toMatchObject({ tipo: 'mixto', precioUnitario: 65000 });
    expect(conItem.total).toBe(65000);
  });

  it('se guarda en un presupuesto', async () => {
    const res = await post('/api/presupuestos', { vehiculoId, items: [mixto, { tipo: 'mano_obra', descripcion: 'Alineación', cantidad: 1, precioUnitario: 20000 }] });
    expect(res.status).toBe(201);
    const p = await json<PresupuestoDetalle>(res);
    expect(p.itemsDetalle.map((i) => i.tipo)).toEqual(['mixto', 'mano_obra']);
    expect(p.total).toBe(85000);
  });

  it('rechaza un tipo desconocido', async () => {
    const o = await json<OrdenDetalle>(await post('/api/ordenes', { vehiculoId, motivoCliente: 'Otro' }));
    expect((await post(`/api/ordenes/${o.id}/items`, { ...mixto, tipo: 'otro' })).status).toBe(400);
  });
});
