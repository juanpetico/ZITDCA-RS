import type { BusquedaResponse, ClienteDetalle, VehiculoDetalle } from '@zitdcars/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, cookieDe, crearUsuario, login } from './helpers';

let cookie: string;

beforeAll(async () => {
  await crearUsuario();
  cookie = cookieDe(await login('10.1.0.1'));
});

const json = async <T>(res: Response) => (await res.json()) as T;

async function crearCliente(datos: Record<string, unknown> = {}) {
  const res = await api('/api/clientes', {
    method: 'POST',
    cookie,
    body: { tipo: 'persona', nombre: 'Marcela Rojas', telefono: '9 1234 5678', ...datos },
  });
  expect(res.status).toBe(201);
  return json<ClienteDetalle>(res);
}

async function crearVehiculo(clienteId: string, datos: Record<string, unknown> = {}) {
  return api('/api/vehiculos', {
    method: 'POST',
    cookie,
    body: { clienteId, patente: 'RTPX18', marca: 'Chevrolet', modelo: 'Sail', anio: 2020, ...datos },
  });
}

describe('clientes', () => {
  it('exigen sesión', async () => {
    expect((await api('/api/clientes')).status).toBe(401);
    expect((await api('/api/buscar?q=ab')).status).toBe(401);
  });

  it('crea un cliente normalizando RUT y teléfono', async () => {
    const c = await crearCliente({ nombre: 'Andrea Muñoz', rut: '12.345.678-5', email: 'Andrea@Mail.CL' });
    expect(c).toMatchObject({
      tipo: 'persona',
      nombre: 'Andrea Muñoz',
      rut: '123456785',
      telefono: '56912345678',
      email: 'andrea@mail.cl',
      vehiculos: [],
    });
    expect(c.id).toMatch(/^[0-9A-Z]{26}$/);
  });

  it('responde 400 con el error de cada campo', async () => {
    const res = await api('/api/clientes', {
      method: 'POST',
      cookie,
      body: { tipo: 'persona', nombre: 'X', telefono: '12', rut: '11.111.111-2' },
    });
    expect(res.status).toBe(400);
    const body = await json<{ error: string; campos: Record<string, string> }>(res);
    expect(body.error).toBe('datos_invalidos');
    expect(Object.keys(body.campos).sort()).toEqual(['nombre', 'rut', 'telefono']);
  });

  it('el contacto solo se guarda para empresas', async () => {
    const empresa = await crearCliente({ tipo: 'empresa', nombre: 'Transportes Norte Ltda.', contactoNombre: 'Sofía' });
    expect(empresa.contactoNombre).toBe('Sofía');
    const persona = await crearCliente({ nombre: 'Pedro Castillo', contactoNombre: 'Sofía' });
    expect(persona.contactoNombre).toBeNull();
  });

  it('edita un cliente y responde 404 si no existe', async () => {
    const c = await crearCliente({ nombre: 'Jorge Vega' });
    const res = await api(`/api/clientes/${c.id}`, {
      method: 'PUT',
      cookie,
      body: { tipo: 'persona', nombre: 'Jorge Vega Soto', telefono: '+56 9 8765 4321', notas: 'Prefiere WhatsApp' },
    });
    expect(res.status).toBe(200);
    expect(await json<ClienteDetalle>(res)).toMatchObject({ nombre: 'Jorge Vega Soto', telefono: '56987654321', notas: 'Prefiere WhatsApp' });

    const noExiste = await api('/api/clientes/NOEXISTE', {
      method: 'PUT',
      cookie,
      body: { tipo: 'persona', nombre: 'Nadie', telefono: '912345678' },
    });
    expect(noExiste.status).toBe(404);
    expect((await api('/api/clientes/NOEXISTE', { cookie })).status).toBe(404);
  });

  it('lista con búsqueda sin tildes, por teléfono y filtro por tipo', async () => {
    await crearCliente({ nombre: 'Carla Núñez', telefono: '9 5555 1212' });
    const porNombre = await json<{ clientes: { nombre: string }[]; total: number }>(
      await api('/api/clientes?q=nunez', { cookie }),
    );
    expect(porNombre.clientes.map((c) => c.nombre)).toEqual(['Carla Núñez']);
    expect(porNombre.total).toBe(1);

    const porTelefono = await json<{ clientes: { nombre: string }[] }>(await api('/api/clientes?q=5555', { cookie }));
    expect(porTelefono.clientes.map((c) => c.nombre)).toContain('Carla Núñez');

    const empresas = await json<{ clientes: { tipo: string }[] }>(await api('/api/clientes?tipo=empresa', { cookie }));
    expect(empresas.clientes.length).toBeGreaterThan(0);
    expect(empresas.clientes.every((c) => c.tipo === 'empresa')).toBe(true);
  });

  it('los caracteres % y _ de la búsqueda no actúan como comodines', async () => {
    const r = await json<{ clientes: unknown[] }>(await api('/api/clientes?q=%25%25', { cookie }));
    expect(r.clientes).toEqual([]);
  });
});

describe('vehículos', () => {
  it('crea un vehículo con la patente normalizada y lo muestra en el cliente', async () => {
    const c = await crearCliente({ nombre: 'Luis Araya' });
    const res = await crearVehiculo(c.id, { patente: 'hj-kl·42', marca: 'Toyota', modelo: 'Hilux', anio: '2018' });
    expect(res.status).toBe(201);
    const v = await json<VehiculoDetalle>(res);
    expect(v).toMatchObject({ patente: 'HJKL42', anio: 2018, cliente: { id: c.id, nombre: 'Luis Araya' } });

    const detalle = await json<ClienteDetalle>(await api(`/api/clientes/${c.id}`, { cookie }));
    expect(detalle.vehiculos.map((x) => x.patente)).toEqual(['HJKL42']);

    const listado = await json<{ clientes: { id: string; patentes: string[] }[] }>(await api('/api/clientes?q=araya', { cookie }));
    expect(listado.clientes.find((x) => x.id === c.id)?.patentes).toEqual(['HJKL42']);
  });

  it('lista los modelos registrados de una marca, sin distinguir mayúsculas', async () => {
    const c = await crearCliente({ nombre: 'Flota Modelos' });
    await crearVehiculo(c.id, { patente: 'MDLS11', marca: 'Chery', modelo: 'Tiggo 2 Pro' });
    await crearVehiculo(c.id, { patente: 'MDLS22', marca: 'chery', modelo: 'Arrizo 5' });
    await crearVehiculo(c.id, { patente: 'MDLS33', marca: 'Chery', modelo: 'Arrizo 5' });
    const res = await api('/api/vehiculos/modelos?marca=CHERY', { cookie });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ modelos: ['Arrizo 5', 'Tiggo 2 Pro'] });
    expect(await (await api('/api/vehiculos/modelos', { cookie })).json()).toEqual({ modelos: [] });
  });

  it('no permite patentes repetidas (409 con el id del existente)', async () => {
    const c = await crearCliente({ nombre: 'Dueño Uno' });
    const primero = await json<VehiculoDetalle>(await crearVehiculo(c.id, { patente: 'GBWS77' }));
    const otro = await crearCliente({ nombre: 'Dueño Dos' });
    const res = await crearVehiculo(otro.id, { patente: 'gbws-77' });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'patente_duplicada', vehiculoId: primero.id });
  });

  it('valida que el cliente exista', async () => {
    const res = await crearVehiculo('NOEXISTE', { patente: 'ZZZZ99' });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ campos: { clienteId: 'El cliente no existe' } });
  });

  it('busca por patente exacta y traspasa el vehículo a otro dueño', async () => {
    const a = await crearCliente({ nombre: 'Vendedor' });
    const b = await crearCliente({ nombre: 'Comprador' });
    const v = await json<VehiculoDetalle>(await crearVehiculo(a.id, { patente: 'KZDF03', marca: 'Hyundai', modelo: 'Accent' }));

    const porPatente = await api('/api/vehiculos/patente/kzdf-03', { cookie });
    expect(porPatente.status).toBe(200);
    expect((await json<VehiculoDetalle>(porPatente)).id).toBe(v.id);
    expect((await api('/api/vehiculos/patente/NOEXIS', { cookie })).status).toBe(404);

    const res = await api(`/api/vehiculos/${v.id}`, {
      method: 'PUT',
      cookie,
      body: { clienteId: b.id, patente: 'KZDF03', marca: 'Hyundai', modelo: 'Accent', anio: 2019 },
    });
    expect(res.status).toBe(200);
    expect(await json<VehiculoDetalle>(res)).toMatchObject({ anio: 2019, cliente: { id: b.id } });
    const vendedor = await json<ClienteDetalle>(await api(`/api/clientes/${a.id}`, { cookie }));
    expect(vendedor.vehiculos).toEqual([]);
  });

  it('un cliente con vehículos no se puede borrar; sin vehículos sí', async () => {
    const c = await crearCliente({ nombre: 'Con Auto' });
    const v = await json<VehiculoDetalle>(await crearVehiculo(c.id, { patente: 'BBCC11' }));
    const bloqueado = await api(`/api/clientes/${c.id}`, { method: 'DELETE', cookie });
    expect(bloqueado.status).toBe(409);
    expect(await bloqueado.json()).toEqual({ error: 'cliente_con_vehiculos' });

    expect((await api(`/api/vehiculos/${v.id}`, { method: 'DELETE', cookie })).status).toBe(204);
    expect((await api(`/api/clientes/${c.id}`, { method: 'DELETE', cookie })).status).toBe(204);
    expect((await api(`/api/clientes/${c.id}`, { cookie })).status).toBe(404);
  });
});

describe('GET /api/buscar', () => {
  it('encuentra vehículos por patente parcial y clientes por nombre', async () => {
    const c = await crearCliente({ nombre: 'Rocío Fernández', telefono: '9 4444 3210' });
    await crearVehiculo(c.id, { patente: 'PQRS45', marca: 'Kia', modelo: 'Rio' });

    const porPatente = await json<BusquedaResponse>(await api('/api/buscar?q=pqrs', { cookie }));
    expect(porPatente.vehiculos.map((v) => v.patente)).toEqual(['PQRS45']);
    expect(porPatente.vehiculos[0]?.cliente.nombre).toBe('Rocío Fernández');
    // El dueño también aparece por la patente de su auto.
    expect(porPatente.clientes.map((x) => x.nombre)).toContain('Rocío Fernández');

    const porNombre = await json<BusquedaResponse>(await api('/api/buscar?q=rocio', { cookie }));
    expect(porNombre.clientes.map((x) => x.nombre)).toEqual(['Rocío Fernández']);
  });

  it('con menos de 2 caracteres no busca', async () => {
    expect(await json<BusquedaResponse>(await api('/api/buscar?q=a', { cookie }))).toEqual({ clientes: [], vehiculos: [] });
  });
});
