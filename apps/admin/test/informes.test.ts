import type { ClienteDetalle, EnlaceInforme, Foto, Informe, OrdenDetalle, VehiculoDetalle } from '@zitdcars/shared';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, cookieDe, crearUsuario, login } from './helpers';

let cookie: string;
let clienteId: string;
let autoA: string;
let autoB: string;
let ordenA: OrdenDetalle;
let ordenB: OrdenDetalle;
let fotoAntes: Foto;
let fotoRecepcion: Foto;

const json = async <T>(res: Response) => (await res.json()) as T;
const post = (path: string, body: unknown) => api(path, { method: 'POST', cookie, body });
const get = (path: string) => api(path, { cookie });
const publico = (path: string, ip = '10.6.9.9') => api(`/api/i/${path}`, { ip });

const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9])], { type: 'image/jpeg' });

async function subirFoto(ordenId: string, tipo: string) {
  const f = new FormData();
  f.set('foto', jpeg(), 'foto.jpg');
  f.set('miniatura', jpeg(), 'min.jpg');
  f.set('tipo', tipo);
  const o = await json<OrdenDetalle>(await api(`/api/ordenes/${ordenId}/fotos`, { method: 'POST', cookie, body: f }));
  return o.fotos.at(-1)!;
}

async function nuevaOrden(vehiculoId: string, km: number, items: [string, number][]) {
  const o = await json<OrdenDetalle>(await post('/api/ordenes', { vehiculoId, km, motivoCliente: 'Mantención de los 10.000 km' }));
  for (const [descripcion, precio] of items) {
    await post(`/api/ordenes/${o.id}/items`, { tipo: 'mano_obra', descripcion, cantidad: 1, precioUnitario: precio });
  }
  return o;
}

beforeAll(async () => {
  await crearUsuario();
  cookie = cookieDe(await login('10.6.0.1'));
  const c = await json<ClienteDetalle>(await post('/api/clientes', { tipo: 'persona', nombre: 'Javiera Fuentes Mora', telefono: '911112222' }));
  clienteId = c.id;
  autoA = (await json<VehiculoDetalle>(await post('/api/vehiculos', { clienteId, patente: 'INFA11', marca: 'Mazda', modelo: '3' }))).id;
  autoB = (await json<VehiculoDetalle>(await post('/api/vehiculos', { clienteId, patente: 'INFB22', marca: 'Kia', modelo: 'Morning' }))).id;
  ordenA = await nuevaOrden(autoA, 45000, [
    ['Cambio de aceite', 30000],
    ['Filtro de aire', 12000],
  ]);
  await api(`/api/ordenes/${ordenA.id}`, { method: 'PATCH', cookie, body: { estado: 'entregado', proximaRevision: 'Revisar pastillas en ~5.000 km' } });
  ordenB = await nuevaOrden(autoB, 80000, [['Alineación', 20000]]);
  fotoAntes = await subirFoto(ordenA.id, 'antes');
  fotoRecepcion = await subirFoto(ordenA.id, 'recepcion');
  // Orden cancelada: nunca aparece.
  const cancelada = await nuevaOrden(autoB, 1, [['No va', 1]]);
  await api(`/api/ordenes/${cancelada.id}`, { method: 'PATCH', cookie, body: { estado: 'cancelada' } });
});

describe('informes: historial', () => {
  it('exige sesión', async () => {
    expect((await api(`/api/informes/historial?clienteId=${clienteId}`)).status).toBe(401);
  });

  it('junta las órdenes del cliente con totales, sin canceladas ni fotos de recepción', async () => {
    const inf = await json<Informe>(await get(`/api/informes/historial?clienteId=${clienteId}`));
    expect(inf.ordenes.map((o) => o.numero)).toEqual([ordenB.numero, ordenA.numero]);
    expect(inf.total).toBe(62000);
    expect(inf.vehiculos.map((v) => v.patente).sort()).toEqual(['INFA11', 'INFB22']);
    const a = inf.ordenes[1]!;
    expect(a).toMatchObject({ km: 45000, total: 42000, proximaRevision: 'Revisar pastillas en ~5.000 km', estado: 'entregado' });
    expect(a.fotos).toEqual([{ id: fotoAntes.id, tipo: 'antes' }]);
    expect(inf.cliente).toMatchObject({ nombre: 'Javiera Fuentes Mora', telefono: '56911112222' });
  });

  it('filtra por vehículo y quita precios, fotos y km', async () => {
    const inf = await json<Informe>(await get(`/api/informes/historial?clienteId=${clienteId}&vehiculoIds=${autoA}&precios=0&fotos=0&km=0`));
    expect(inf.ordenes).toHaveLength(1);
    const o = inf.ordenes[0]!;
    expect(o).toMatchObject({ km: null, total: null, fotos: [] });
    expect(o.items.every((i) => i.precioUnitario === null)).toBe(true);
    expect(inf.total).toBeNull();
  });

  it('filtra por fechas (día en Chile) y valida el rango', async () => {
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
    expect((await json<Informe>(await get(`/api/informes/historial?clienteId=${clienteId}&desde=${hoy}`))).ordenes).toHaveLength(2);
    expect((await json<Informe>(await get(`/api/informes/historial?clienteId=${clienteId}&hasta=2020-01-01`))).ordenes).toHaveLength(0);
    expect((await get(`/api/informes/historial?clienteId=${clienteId}&desde=2026-05-01&hasta=2026-04-01`)).status).toBe(400);
  });

  it('exporta CSV con una fila por ítem', async () => {
    const res = await get(`/api/informes/historial.csv?clienteId=${clienteId}&vehiculoIds=${autoA}`);
    expect(res.headers.get('content-disposition')).toMatch(/historial_INFA11_\d{4}-\d{2}-\d{2}\.csv/);
    const [encabezado, ...filas] = (await res.text()).trim().split('\r\n'); // text() ya quita el BOM
    expect(encabezado).toBe('Orden;Ingreso;Entrega;Patente;Vehículo;Km;Estado;Motivo;Tipo;Trabajo o repuesto;Cantidad;Precio unitario;Subtotal');
    expect(filas).toHaveLength(2);
    expect(filas[0]).toContain(';INFA·11;Mazda 3;45000;Entregado;');
    expect(filas[0]!.endsWith(';Mano de obra;Cambio de aceite;1;30000;30000')).toBe(true);
  });
});

describe('informes: links públicos', () => {
  it('historial: crea el link, guarda solo el hash y muestra el nombre de pila sin teléfono', async () => {
    const res = await post('/api/informes/enlaces', { tipo: 'historial', clienteId, vehiculoIds: [autoA] });
    expect(res.status).toBe(201);
    const { token } = await json<EnlaceInforme>(res);
    const fila = await env.DB.prepare('select token_hash from informes where token_hash = ?').bind(token).first();
    expect(fila).toBeNull();

    const pub = await publico(token);
    expect(pub.status).toBe(200);
    const inf = await json<Informe>(pub);
    expect(inf.cliente).toEqual({ nombre: 'Javiera', tipo: 'persona', telefono: null });
    expect(inf.ordenes.map((o) => o.numero)).toEqual([ordenA.numero]);
    expect(inf.expiraAt).not.toBeNull();
  });

  it('las fotos solo se sirven si son del informe', async () => {
    const { token } = await json<EnlaceInforme>(await post('/api/informes/enlaces', { tipo: 'historial', clienteId, vehiculoIds: [autoA] }));
    expect((await publico(`${token}/fotos/${fotoAntes.id}?min=1`)).status).toBe(200);
    expect((await publico(`${token}/fotos/${fotoRecepcion.id}`)).status).toBe(404);

    const sinFotos = await json<EnlaceInforme>(await post('/api/informes/enlaces', { tipo: 'historial', clienteId, fotos: false }));
    expect((await publico(`${sinFotos.token}/fotos/${fotoAntes.id}`)).status).toBe(404);
    const soloB = await json<EnlaceInforme>(await post('/api/informes/enlaces', { tipo: 'historial', clienteId, vehiculoIds: [autoB] }));
    expect((await publico(`${soloB.token}/fotos/${fotoAntes.id}`)).status).toBe(404);
  });

  it('no crea links de un historial vacío', async () => {
    expect((await post('/api/informes/enlaces', { tipo: 'historial', clienteId, hasta: '2020-01-01' })).status).toBe(409);
  });

  it('entrega: una orden, anula el link anterior y queda en la bitácora', async () => {
    const primero = await json<EnlaceInforme>(await post('/api/informes/enlaces', { tipo: 'entrega', ordenId: ordenA.id }));
    const segundo = await json<EnlaceInforme>(await post('/api/informes/enlaces', { tipo: 'entrega', ordenId: ordenA.id, precios: false }));
    expect((await publico(primero.token)).status).toBe(404);
    const inf = await json<Informe>(await publico(segundo.token));
    expect(inf).toMatchObject({ tipo: 'entrega', total: null });
    expect(inf.ordenes).toHaveLength(1);
    expect(inf.ordenes[0]!.proximaRevision).toBe('Revisar pastillas en ~5.000 km');

    const o = await json<OrdenDetalle>(await get(`/api/ordenes/${ordenA.id}`));
    expect(o.eventos.filter((e) => e.tipo === 'informe')).toHaveLength(2);
    expect(o.eventos[0]!.texto).toMatch(/^Informe de entrega enviado \(link válido hasta el /);
  });

  it('link inválido 404, vencido 410 y rate limit 429', async () => {
    expect((await publico('no-es-un-token')).status).toBe(404);
    expect((await publico('a'.repeat(22))).status).toBe(404);

    const { token, id } = await json<EnlaceInforme>(await post('/api/informes/enlaces', { tipo: 'entrega', ordenId: ordenB.id }));
    await env.DB.prepare('update informes set expira_at = ? where id = ?').bind('2020-01-01T00:00:00.000Z', id).run();
    expect((await publico(token)).status).toBe(410);

    let ultimo = 0;
    for (let i = 0; i < 61; i++) ultimo = (await publico(token, '10.6.7.7')).status;
    expect(ultimo).toBe(429);
  });

  it('la próxima revisión se edita en la orden', async () => {
    const o = await json<OrdenDetalle>(await api(`/api/ordenes/${ordenB.id}`, { method: 'PATCH', cookie, body: { proximaRevision: 'Cambiar neumáticos traseros' } }));
    expect(o.proximaRevision).toBe('Cambiar neumáticos traseros');
    const vacio = await json<OrdenDetalle>(await api(`/api/ordenes/${ordenB.id}`, { method: 'PATCH', cookie, body: { proximaRevision: '' } }));
    expect(vacio.proximaRevision).toBeNull();
  });
});
