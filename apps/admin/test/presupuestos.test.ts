import type { ClienteDetalle, OrdenDetalle, PresupuestoDetalle, PresupuestoListado, PresupuestoPublico, VehiculoDetalle } from '@zitdcars/shared';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, cookieDe, crearUsuario, login } from './helpers';

let cookie: string;
let clienteId: string;
let vehiculoId: string;

const json = async <T>(res: Response) => (await res.json()) as T;
const post = (path: string, body: unknown) => api(path, { method: 'POST', cookie, body });
/** Llamada pública (sin cookie) desde una IP propia, para no chocar con el rate limit de otros tests. */
const publico = (path: string, ip: string, init: { method?: string; body?: unknown } = {}) => api(`/api/p/${path}`, { ...init, ip });

async function nuevoPresupuesto(body: Record<string, unknown>, items = 2) {
  const p = await json<PresupuestoDetalle>(await post('/api/presupuestos', body));
  let d = p;
  for (let i = 0; i < items; i++) {
    d = await json<PresupuestoDetalle>(
      await post(`/api/presupuestos/${p.id}/items`, {
        tipo: i === 0 ? 'mano_obra' : 'repuesto',
        descripcion: i === 0 ? 'Cambio de pastillas' : `Repuesto ${i}`,
        cantidad: 1,
        precioUnitario: 10000 * (i + 1),
      }),
    );
  }
  return d;
}

beforeAll(async () => {
  await crearUsuario();
  cookie = cookieDe(await login('10.3.0.1'));
  const c = await json<ClienteDetalle>(
    await post('/api/clientes', { tipo: 'persona', nombre: 'Rodrigo Pérez Lagos', telefono: '987654321' }),
  );
  const v = await json<VehiculoDetalle>(
    await post('/api/vehiculos', { clienteId: c.id, patente: 'PRES12', marca: 'Kia', modelo: 'Rio' }),
  );
  clienteId = c.id;
  vehiculoId = v.id;
});

describe('presupuestos: creación y edición', () => {
  it('exige sesión', async () => {
    expect((await api('/api/presupuestos')).status).toBe(401);
  });

  it('suelto: toma el dueño del vehículo; numera P-0001, P-0002…', async () => {
    const res = await post('/api/presupuestos', { vehiculoId });
    expect(res.status).toBe(201);
    const p = await json<PresupuestoDetalle>(res);
    expect(p).toMatchObject({ numero: 1, estado: 'borrador', cliente: { id: clienteId }, vehiculo: { patente: 'PRES12' }, total: 0 });
    const otro = await json<PresupuestoDetalle>(await post('/api/presupuestos', { clienteId }));
    expect(otro.numero).toBe(2);
    expect(otro.vehiculo).toBeNull();
  });

  it('se crea de una vez con sus ítems y condiciones (el panel lo guarda recién al apretar "Guardar")', async () => {
    const res = await post('/api/presupuestos', {
      clienteId,
      notas: 'Válido por 15 días',
      items: [
        { tipo: 'mano_obra', descripcion: 'Cambio de embrague', cantidad: 1, precioUnitario: '120.000' },
        { tipo: 'repuesto', descripcion: 'Kit de embrague', cantidad: '1', precioUnitario: 95000 },
      ],
    });
    expect(res.status).toBe(201);
    const p = await json<PresupuestoDetalle>(res);
    expect(p).toMatchObject({ estado: 'borrador', notas: 'Válido por 15 días', items: 2, total: 215000 });
    expect(p.itemsDetalle.map((i) => i.descripcion)).toEqual(['Cambio de embrague', 'Kit de embrague']);

    const malo = await post('/api/presupuestos', { clienteId, items: [{ tipo: 'repuesto', descripcion: 'x', cantidad: 1, precioUnitario: 1 }] });
    expect(malo.status).toBe(400);
  });

  it('valida que venga algo a quién presupuestar', async () => {
    const res = await post('/api/presupuestos', {});
    expect(res.status).toBe(400);
  });

  it('calcula el total de los ítems y permite editarlos y borrarlos', async () => {
    const p = await nuevoPresupuesto({ clienteId });
    expect(p.total).toBe(30000);
    const item = p.itemsDetalle[1]!;
    const editado = await json<PresupuestoDetalle>(
      await api(`/api/presupuestos/${p.id}/items/${item.id}`, { method: 'PUT', cookie, body: { ...item, cantidad: 2 } }),
    );
    expect(editado.total).toBe(50000);
    const sinItem = await json<PresupuestoDetalle>(await api(`/api/presupuestos/${p.id}/items/${item.id}`, { method: 'DELETE', cookie }));
    expect(sinItem.total).toBe(10000);
  });

  it('solo se borra un borrador', async () => {
    const p = await nuevoPresupuesto({ clienteId }, 1);
    await post(`/api/presupuestos/${p.id}/enlace`, {});
    expect((await api(`/api/presupuestos/${p.id}`, { method: 'DELETE', cookie })).status).toBe(409);
    const b = await nuevoPresupuesto({ clienteId }, 0);
    expect((await api(`/api/presupuestos/${b.id}`, { method: 'DELETE', cookie })).status).toBe(204);
  });

  it('no genera link si no tiene ítems', async () => {
    const p = await nuevoPresupuesto({ clienteId }, 0);
    expect((await post(`/api/presupuestos/${p.id}/enlace`, {})).status).toBe(409);
  });
});

describe('presupuesto desde una orden', () => {
  it('pasa la orden a Presupuesto y, al aprobar en parte, copia solo los ítems aprobados y la deja En reparación', async () => {
    const orden = await json<OrdenDetalle>(await post('/api/ordenes', { vehiculoId, motivoCliente: 'Frenos' }));
    const p = await nuevoPresupuesto({ ordenId: orden.id }, 3);
    expect(p).toMatchObject({ ordenId: orden.id, ordenNumero: orden.numero, cliente: { id: clienteId } });
    let o = await json<OrdenDetalle>(await api(`/api/ordenes/${orden.id}`, { cookie }));
    expect(o.estado).toBe('presupuesto');

    const [a, , c] = p.itemsDetalle;
    const res = await post(`/api/presupuestos/${p.id}/decision`, {
      decision: 'aprobado_parcial',
      itemsAprobados: [a!.id, c!.id],
      medio: 'llamada',
      nota: 'Lo segundo lo ve el próximo mes',
    });
    expect(res.status).toBe(200);
    const d = await json<PresupuestoDetalle>(res);
    expect(d).toMatchObject({ estado: 'aprobado_parcial', totalAprobado: 40000, total: 60000 });
    expect(d.itemsDetalle.map((i) => i.aprobado)).toEqual([true, false, true]);
    expect(d.aprobaciones[0]).toMatchObject({ decision: 'aprobado_parcial', medio: 'llamada', tieneRespaldo: false });

    o = await json<OrdenDetalle>(await api(`/api/ordenes/${orden.id}`, { cookie }));
    expect(o.estado).toBe('en_reparacion');
    expect(o.items.map((i) => i.descripcion)).toEqual(['Cambio de pastillas', 'Repuesto 2']);
    expect(o.total).toBe(40000);
    expect(o.eventos.some((e) => e.tipo === 'presupuesto' && e.texto.includes('2 de 3 ítems'))).toBe(true);

    // Ya decidido: no se edita ni se vuelve a decidir.
    expect((await post(`/api/presupuestos/${p.id}/decision`, { decision: 'rechazado', medio: 'presencial' })).status).toBe(409);
    expect((await post(`/api/presupuestos/${p.id}/items`, { tipo: 'repuesto', descripcion: 'Filtro de aire', cantidad: 1, precioUnitario: 5000 })).status).toBe(409);
  });

  it('una parcial con todos los ítems cuenta como aprobación completa; el rechazo no toca la orden', async () => {
    const orden = await json<OrdenDetalle>(await post('/api/ordenes', { vehiculoId, motivoCliente: 'Aceite' }));
    const p = await nuevoPresupuesto({ ordenId: orden.id }, 2);
    const d = await json<PresupuestoDetalle>(
      await post(`/api/presupuestos/${p.id}/decision`, {
        decision: 'aprobado_parcial',
        itemsAprobados: p.itemsDetalle.map((i) => i.id),
        medio: 'presencial',
      }),
    );
    expect(d.estado).toBe('aprobado');

    const orden2 = await json<OrdenDetalle>(await post('/api/ordenes', { vehiculoId, motivoCliente: 'Luces' }));
    const r = await nuevoPresupuesto({ ordenId: orden2.id }, 1);
    await post(`/api/presupuestos/${r.id}/decision`, { decision: 'rechazado', medio: 'whatsapp' });
    const o = await json<OrdenDetalle>(await api(`/api/ordenes/${orden2.id}`, { cookie }));
    expect(o.estado).toBe('presupuesto');
    expect(o.items).toHaveLength(0);
  });

  it('una parcial sin ítems es inválida', async () => {
    const p = await nuevoPresupuesto({ clienteId }, 1);
    const res = await post(`/api/presupuestos/${p.id}/decision`, { decision: 'aprobado_parcial', itemsAprobados: [], medio: 'presencial' });
    expect(res.status).toBe(400);
  });

  it('guarda y sirve el respaldo de la decisión (solo JPEG/WebP)', async () => {
    const p = await nuevoPresupuesto({ clienteId }, 1);
    const d = await json<PresupuestoDetalle>(await post(`/api/presupuestos/${p.id}/decision`, { decision: 'aprobado', medio: 'presencial' }));
    const aprobacionId = d.aprobaciones[0]!.id;
    const url = `/api/presupuestos/${p.id}/aprobaciones/${aprobacionId}/respaldo`;

    const malo = new FormData();
    malo.set('respaldo', new File([new Uint8Array([1, 2, 3, 4])], 'x.png', { type: 'image/png' }));
    expect((await api(url, { method: 'POST', cookie, body: malo })).status).toBe(415);

    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const bueno = new FormData();
    bueno.set('respaldo', new File([jpeg], 'firma.jpg', { type: 'image/jpeg' }));
    const res = await api(url, { method: 'POST', cookie, body: bueno });
    expect(res.status).toBe(201);
    expect((await json<PresupuestoDetalle>(res)).aprobaciones[0]?.tieneRespaldo).toBe(true);
    const img = await api(url, { cookie });
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/jpeg');
  });
});

describe('link público /api/p/:token', () => {
  it('es público, muestra solo lo necesario y el cliente puede aprobar en parte', async () => {
    const orden = await json<OrdenDetalle>(await post('/api/ordenes', { vehiculoId, motivoCliente: 'Revisión' }));
    const p = await nuevoPresupuesto({ ordenId: orden.id, notas: 'Válido por 15 días' }, 2);
    const enlace = await json<{ token: string; expiraAt: string }>(await post(`/api/presupuestos/${p.id}/enlace`, {}));
    expect(enlace.token).toMatch(/^[A-Za-z0-9_-]{22}$/);

    // En la base solo queda el hash.
    const fila = await env.DB.prepare('select token_hash from presupuestos where id = ?').bind(p.id).first<{ token_hash: string }>();
    expect(fila?.token_hash).not.toBe(enlace.token);
    expect(fila?.token_hash).toHaveLength(64);

    const res = await publico(enlace.token, '10.4.0.1');
    expect(res.status).toBe(200);
    const v = await json<PresupuestoPublico>(res);
    expect(v).toMatchObject({ estado: 'enviado', clienteNombre: 'Rodrigo', total: 30000, notas: 'Válido por 15 días', vehiculo: { patente: 'PRES12' } });
    expect(JSON.stringify(v)).not.toContain('987654321');
    expect(JSON.stringify(v)).not.toContain(clienteId);

    const detalle = await json<PresupuestoDetalle>(await api(`/api/presupuestos/${p.id}`, { cookie }));
    expect(detalle.estado).toBe('enviado');
    expect(detalle.linkExpiraAt).toBe(enlace.expiraAt);

    const decision = await publico(`${enlace.token}/decision`, '10.4.0.1', {
      method: 'POST',
      body: { decision: 'aprobado_parcial', itemsAprobados: [v.items[0]!.id] },
    });
    expect(decision.status).toBe(200);
    expect((await json<PresupuestoPublico>(decision)).estado).toBe('aprobado_parcial');

    const final = await json<PresupuestoDetalle>(await api(`/api/presupuestos/${p.id}`, { cookie }));
    expect(final.aprobaciones[0]).toMatchObject({ medio: 'link', decision: 'aprobado_parcial' });
    const o = await json<OrdenDetalle>(await api(`/api/ordenes/${orden.id}`, { cookie }));
    expect(o.estado).toBe('en_reparacion');
    expect(o.items).toHaveLength(1);

    // Segunda respuesta: rechazada.
    const otra = await publico(`${enlace.token}/decision`, '10.4.0.1', { method: 'POST', body: { decision: 'rechazado' } });
    expect(otra.status).toBe(409);
  });

  it('token inválido → 404; regenerar anula el anterior; vencido → 410', async () => {
    expect((await publico('no-existe-este-token-xx', '10.5.0.1')).status).toBe(404);
    expect((await publico('../../etc', '10.5.0.1')).status).toBe(404);
    const p = await nuevoPresupuesto({ clienteId }, 1);
    const primero = await json<{ token: string }>(await post(`/api/presupuestos/${p.id}/enlace`, {}));
    const segundo = await json<{ token: string }>(await post(`/api/presupuestos/${p.id}/enlace`, {}));
    expect((await publico(primero.token, '10.5.0.1')).status).toBe(404);
    expect((await publico(segundo.token, '10.5.0.1')).status).toBe(200);

    await env.DB.prepare('update presupuestos set token_expira_at = ? where id = ?').bind('2020-01-01T00:00:00.000Z', p.id).run();
    expect((await publico(segundo.token, '10.5.0.1')).status).toBe(410);
  });

  it('anular el link lo deja inservible', async () => {
    const p = await nuevoPresupuesto({ clienteId }, 1);
    const { token } = await json<{ token: string }>(await post(`/api/presupuestos/${p.id}/enlace`, {}));
    const d = await json<PresupuestoDetalle>(await api(`/api/presupuestos/${p.id}/enlace`, { method: 'DELETE', cookie }));
    expect(d.linkExpiraAt).toBeNull();
    expect((await publico(token, '10.6.0.1')).status).toBe(404);
  });

  it('tiene rate limit por IP', async () => {
    const codigos: number[] = [];
    for (let i = 0; i < 62; i++) codigos.push((await publico('token-de-prueba-que-no-existe', '10.7.0.1')).status);
    expect(codigos.slice(0, 60).every((c) => c === 404)).toBe(true);
    expect(codigos.slice(60)).toEqual([429, 429]);
    // Otra IP no se ve afectada.
    expect((await publico('token-de-prueba-que-no-existe', '10.7.0.2')).status).toBe(404);
  });

  it('el listado separa pendientes y respondidos y busca por número', async () => {
    const pendientes = await json<{ presupuestos: PresupuestoListado[] }>(await api('/api/presupuestos', { cookie }));
    expect(pendientes.presupuestos.every((p) => p.estado === 'borrador' || p.estado === 'enviado')).toBe(true);
    const respondidos = await json<{ presupuestos: PresupuestoListado[] }>(await api('/api/presupuestos?estado=respondidos', { cookie }));
    expect(respondidos.presupuestos.length).toBeGreaterThan(0);
    expect(respondidos.presupuestos.every((p) => !['borrador', 'enviado'].includes(p.estado))).toBe(true);
    const parcial = respondidos.presupuestos.find((p) => p.estado === 'aprobado_parcial' && p.items === 3);
    expect(parcial).toMatchObject({ total: 60000, totalAprobado: 40000 });
    const uno = await json<{ presupuestos: PresupuestoListado[] }>(await api('/api/presupuestos?estado=todos&q=P-0001', { cookie }));
    expect(uno.presupuestos.map((p) => p.numero)).toEqual([1]);
    const porPatente = await json<{ presupuestos: PresupuestoListado[] }>(await api('/api/presupuestos?estado=todos&q=pres12', { cookie }));
    expect(porPatente.presupuestos.length).toBeGreaterThan(0);
  });
});
