import type { ClienteDetalle, OrdenDetalle, VehiculoDetalle } from '@zitdcars/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, cookieDe, crearUsuario, login } from './helpers';

let cookie: string;
let orden: OrdenDetalle;

const json = async <T>(res: Response) => (await res.json()) as T;
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9])], { type: 'image/jpeg' });

async function subir(tipo: string) {
  const f = new FormData();
  f.set('foto', jpeg(), 'foto.jpg');
  f.set('miniatura', jpeg(), 'min.jpg');
  f.set('tipo', tipo);
  const o = await json<OrdenDetalle>(await api(`/api/ordenes/${orden.id}/fotos`, { method: 'POST', cookie, body: f }));
  return o.fotos.at(-1)!;
}

beforeAll(async () => {
  await crearUsuario();
  cookie = cookieDe(await login('10.7.0.1'));
  const c = await json<ClienteDetalle>(await api('/api/clientes', { method: 'POST', cookie, body: { tipo: 'persona', nombre: 'Rocío Tapia', telefono: '933334444' } }));
  const v = await json<VehiculoDetalle>(
    await api('/api/vehiculos', { method: 'POST', cookie, body: { clienteId: c.id, patente: 'FOTO12', marca: 'Suzuki', modelo: 'Swift' } }),
  );
  orden = await json<OrdenDetalle>(await api('/api/ordenes', { method: 'POST', cookie, body: { vehiculoId: v.id, motivoCliente: 'Ruido en el freno' } }));
});

describe('cambiar el tipo de una foto', () => {
  it('pasa de antes a después y lo anota en la bitácora', async () => {
    const foto = await subir('antes');
    const res = await api(`/api/fotos/${foto.id}`, { method: 'PATCH', cookie, body: { tipo: 'despues' } });
    expect(res.status).toBe(200);
    const o = await json<OrdenDetalle>(res);
    expect(o.fotos.find((f) => f.id === foto.id)?.tipo).toBe('despues');
    expect(o.eventos.some((e) => e.texto === 'Foto cambiada de antes a después')).toBe(true);
  });

  it('sin cambio no anota nada', async () => {
    const foto = await subir('recepcion');
    const o = await json<OrdenDetalle>(await api(`/api/fotos/${foto.id}`, { method: 'PATCH', cookie, body: { tipo: 'recepcion' } }));
    expect(o.eventos.filter((e) => e.texto.startsWith('Foto cambiada'))).toHaveLength(1);
  });

  it('rechaza tipos inválidos, fotos inexistentes y sin sesión', async () => {
    const foto = await subir('antes');
    expect((await api(`/api/fotos/${foto.id}`, { method: 'PATCH', cookie, body: { tipo: 'respaldo' } })).status).toBe(400);
    expect((await api('/api/fotos/no-existe', { method: 'PATCH', cookie, body: { tipo: 'antes' } })).status).toBe(404);
    expect((await api(`/api/fotos/${foto.id}`, { method: 'PATCH', body: { tipo: 'despues' } })).status).toBe(401);
  });
});
