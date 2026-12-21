import type { ClienteDetalle, OrdenDetalle, OrdenListado, VehiculoDetalle } from '@zitdcars/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, cookieDe, crearUsuario, login } from './helpers';

let cookie: string;
let clienteId: string;
let vehiculoId: string;

const json = async <T>(res: Response) => (await res.json()) as T;

async function nuevoVehiculo(patente: string, nombre = 'Cliente Prueba') {
  const c = await json<ClienteDetalle>(
    await api('/api/clientes', { method: 'POST', cookie, body: { tipo: 'persona', nombre, telefono: '912345678' } }),
  );
  const v = await json<VehiculoDetalle>(
    await api('/api/vehiculos', { method: 'POST', cookie, body: { clienteId: c.id, patente, marca: 'Toyota', modelo: 'Yaris' } }),
  );
  return { c, v };
}

async function recibir(body: Record<string, unknown>) {
  return api('/api/ordenes', { method: 'POST', cookie, body: { vehiculoId, motivoCliente: 'Ruido al frenar', ...body } });
}

const patch = (id: string, body: Record<string, unknown>) => api(`/api/ordenes/${id}`, { method: 'PATCH', cookie, body });

beforeAll(async () => {
  await crearUsuario();
  cookie = cookieDe(await login('10.2.0.1'));
  const { c, v } = await nuevoVehiculo('FGHJ12', 'Pamela Soto');
  clienteId = c.id;
  vehiculoId = v.id;
});

describe('recepción', () => {
  it('exige sesión', async () => {
    expect((await api('/api/ordenes')).status).toBe(401);
  });

  it('crea la orden con número correlativo, a nombre del dueño, y la registra en la bitácora', async () => {
    const res = await recibir({ km: '123.456', combustible: 2, estadoRecepcion: { danos: ['Rayones'], nota: 'Puerta trasera' } });
    expect(res.status).toBe(201);
    const o = await json<OrdenDetalle>(res);
    expect(o).toMatchObject({
      numero: 1,
      estado: 'recibido',
      clienteId,
      km: 123456,
      combustible: 2,
      faltaRepuesto: false,
      estadoRecepcion: { danos: ['Rayones'], nota: 'Puerta trasera' },
      vehiculo: { patente: 'FGHJ12' },
      cliente: { nombre: 'Pamela Soto' },
      total: 0,
    });
    expect(o.eventos).toHaveLength(1);
    expect(o.eventos[0]).toMatchObject({ tipo: 'creada' });
    expect(o.eventos[0]?.texto).toContain('123.456 km');

    const segunda = await json<OrdenDetalle>(await recibir({}));
    expect(segunda.numero).toBe(2);
  });

  it('guarda y edita el tipo de trabajo, sin repetidos', async () => {
    const o = await json<OrdenDetalle>(await recibir({ tiposTrabajo: ['frenos', 'mantencion', 'frenos'] }));
    expect(o.tiposTrabajo).toEqual(['frenos', 'mantencion']);
    expect((await json<OrdenDetalle>(await recibir({}))).tiposTrabajo).toEqual([]);
    expect((await recibir({ tiposTrabajo: ['pintura'] })).status).toBe(400);

    const editada = await json<OrdenDetalle>(await patch(o.id, { tiposTrabajo: ['suspension'] }));
    expect(editada.tiposTrabajo).toEqual(['suspension']);
    expect(editada.eventos[0]?.texto).toContain('tipo de trabajo');
    // El mismo conjunto en otro orden no es un cambio.
    await patch(o.id, { tiposTrabajo: ['frenos', 'motor'] });
    const sinCambio = await json<OrdenDetalle>(await patch(o.id, { tiposTrabajo: ['motor', 'frenos'] }));
    expect(sinCambio.eventos.filter((e) => e.texto.includes('tipo de trabajo'))).toHaveLength(2);
  });

  it('valida los datos', async () => {
    const res = await api('/api/ordenes', { method: 'POST', cookie, body: { vehiculoId: 'NOEXISTE', motivoCliente: 'x', km: 'mucho' } });
    expect(res.status).toBe(400);
    const body = await json<{ campos: Record<string, string> }>(res);
    expect(Object.keys(body.campos).sort()).toEqual(['km', 'motivoCliente']);
    const sinVehiculo = await api('/api/ordenes', { method: 'POST', cookie, body: { vehiculoId: 'NOEXISTE', motivoCliente: 'Cambio de aceite' } });
    expect(await sinVehiculo.json()).toMatchObject({ campos: { vehiculoId: 'El vehículo no existe' } });
  });

  it('un elevador ocupado no bloquea: el auto que lo tenía queda sin elevador y se anota en su bitácora', async () => {
    const a = await json<OrdenDetalle>(await recibir({ elevador: 1 }));
    const res = await recibir({ elevador: 1 });
    expect(res.status).toBe(201);
    const b = await json<OrdenDetalle>(res);
    expect(b.elevador).toBe(1);
    expect(b.eventos[0]?.texto).toContain(`se bajó la OT-${String(a.numero).padStart(4, '0')}`);
    const aDespues = await json<OrdenDetalle>(await api(`/api/ordenes/${a.id}`, { cookie }));
    expect(aDespues.elevador).toBeNull();
    expect(aDespues.eventos[0]?.texto).toContain('Bajado del elevador 1');

    // Lo mismo al cambiar el elevador desde la ficha.
    const deVuelta = await json<OrdenDetalle>(await patch(a.id, { elevador: 1 }));
    expect(deVuelta.elevador).toBe(1);
    expect((await json<OrdenDetalle>(await api(`/api/ordenes/${b.id}`, { cookie }))).elevador).toBeNull();

    // Al entregarse, el elevador queda libre.
    const entregada = await json<OrdenDetalle>(await patch(a.id, { estado: 'entregado' }));
    expect(entregada).toMatchObject({ estado: 'entregado', elevador: null });
    expect(entregada.entregadoAt).not.toBeNull();
  });

  it('al pasar a "Listo" se libera el elevador, salvo que el mismo cambio diga otro', async () => {
    const o = await json<OrdenDetalle>(await recibir({ elevador: 2 }));
    expect((await json<OrdenDetalle>(await patch(o.id, { estado: 'listo' }))).elevador).toBeNull();
    const otra = await json<OrdenDetalle>(await recibir({}));
    const conElevador = await json<OrdenDetalle>(await patch(otra.id, { estado: 'listo', elevador: 2 }));
    expect(conElevador).toMatchObject({ estado: 'listo', elevador: 2 });
    // Ya en "Listo", se puede volver a subir.
    expect((await json<OrdenDetalle>(await patch(o.id, { elevador: 1 }))).elevador).toBe(1);
  });
});

describe('detalle de la orden', () => {
  let id: string;
  beforeAll(async () => {
    id = (await json<OrdenDetalle>(await recibir({}))).id;
  });

  it('cambia estado, etiqueta y datos, y cada cambio queda en la bitácora', async () => {
    const res = await patch(id, { estado: 'en_reparacion', faltaRepuesto: true, km: 99000, notasInternas: 'Pedir pastillas' });
    expect(res.status).toBe(200);
    const o = await json<OrdenDetalle>(res);
    expect(o).toMatchObject({ estado: 'en_reparacion', faltaRepuesto: true, km: 99000, notasInternas: 'Pedir pastillas' });
    const textos = o.eventos.map((e) => e.texto);
    expect(textos).toContain('Recibido → En reparación');
    expect(textos).toContain('Marcado: falta repuesto');
    expect(textos).toContain('Actualizado: kilometraje');
    // Las notas internas no generan evento.
    expect(textos.some((t) => t.includes('notas'))).toBe(false);

    // Sin cambios reales no se agrega nada.
    const igual = await json<OrdenDetalle>(await patch(id, { estado: 'en_reparacion' }));
    expect(igual.eventos).toHaveLength(o.eventos.length);
  });

  it('agrega, edita y quita ítems con el total calculado', async () => {
    let o = await json<OrdenDetalle>(
      await api(`/api/ordenes/${id}/items`, {
        method: 'POST',
        cookie,
        body: { tipo: 'repuesto', descripcion: 'Pastillas de freno', cantidad: '2', precioUnitario: '18.990' },
      }),
    );
    o = await json<OrdenDetalle>(
      await api(`/api/ordenes/${id}/items`, {
        method: 'POST',
        cookie,
        body: { tipo: 'mano_obra', descripcion: 'Cambio de pastillas', cantidad: 1, precioUnitario: 25000 },
      }),
    );
    expect(o.items).toHaveLength(2);
    expect(o.total).toBe(2 * 18990 + 25000);

    const pastillas = o.items.find((i) => i.tipo === 'repuesto');
    o = await json<OrdenDetalle>(
      await api(`/api/ordenes/${id}/items/${pastillas?.id}`, {
        method: 'PUT',
        cookie,
        body: { tipo: 'repuesto', descripcion: 'Pastillas de freno', cantidad: 1, precioUnitario: 18990 },
      }),
    );
    expect(o.total).toBe(18990 + 25000);

    const res = await api(`/api/ordenes/${id}/items/${pastillas?.id}`, { method: 'DELETE', cookie });
    o = await json<OrdenDetalle>(res);
    expect(o.total).toBe(25000);
    expect(o.eventos.filter((e) => e.tipo === 'item').map((e) => e.texto.split(':')[0])).toEqual([
      'Ítem quitado',
      'Ítem editado',
      'Ítem agregado',
      'Ítem agregado',
    ]);

    const malo = await api(`/api/ordenes/${id}/items`, {
      method: 'POST',
      cookie,
      body: { tipo: 'repuesto', descripcion: 'X', cantidad: 0, precioUnitario: 10.5 },
    });
    expect(malo.status).toBe(400);
    expect(Object.keys((await json<{ campos: object }>(malo)).campos).sort()).toEqual(['cantidad', 'descripcion', 'precioUnitario']);
  });

  it('agrega notas a mano a la bitácora', async () => {
    const res = await api(`/api/ordenes/${id}/notas`, { method: 'POST', cookie, body: { texto: 'Cliente llamó, pasa el viernes' } });
    expect(res.status).toBe(201);
    const o = await json<OrdenDetalle>(res);
    expect(o.eventos[0]).toMatchObject({ tipo: 'nota', texto: 'Cliente llamó, pasa el viernes' });
  });
});

describe('listado', () => {
  it('filtra activas, por estado, por vehículo y por búsqueda', async () => {
    const otro = await nuevoVehiculo('ZXCV98', 'Ignacio Lagos');
    const ajena = await json<OrdenDetalle>(
      await api('/api/ordenes', { method: 'POST', cookie, body: { vehiculoId: otro.v.id, motivoCliente: 'Mantención' } }),
    );

    const activas = await json<{ ordenes: OrdenListado[] }>(await api('/api/ordenes', { cookie }));
    expect(activas.ordenes.every((o) => o.estado !== 'entregado' && o.estado !== 'cancelada')).toBe(true);
    expect(activas.ordenes[0]?.numero).toBeGreaterThan(activas.ordenes.at(-1)?.numero ?? 0);

    const entregadas = await json<{ ordenes: OrdenListado[] }>(await api('/api/ordenes?estado=entregado', { cookie }));
    expect(entregadas.ordenes.length).toBe(1);

    const delVehiculo = await json<{ ordenes: OrdenListado[] }>(await api(`/api/ordenes?estado=todas&vehiculoId=${otro.v.id}`, { cookie }));
    expect(delVehiculo.ordenes.map((o) => o.id)).toEqual([ajena.id]);

    const porPatente = await json<{ ordenes: OrdenListado[] }>(await api('/api/ordenes?estado=todas&q=zxcv', { cookie }));
    expect(porPatente.ordenes.map((o) => o.id)).toEqual([ajena.id]);
    const porNombre = await json<{ ordenes: OrdenListado[] }>(await api('/api/ordenes?estado=todas&q=ignacio', { cookie }));
    expect(porNombre.ordenes.map((o) => o.id)).toEqual([ajena.id]);
    const porNumero = await json<{ ordenes: OrdenListado[] }>(await api(`/api/ordenes?estado=todas&q=OT-${ajena.numero}`, { cookie }));
    expect(porNumero.ordenes.map((o) => o.id)).toEqual([ajena.id]);

    expect((await api('/api/ordenes?estado=otro', { cookie })).status).toBe(400);
  });

  it('un vehículo o cliente con órdenes no se puede borrar', async () => {
    const borrarVehiculo = await api(`/api/vehiculos/${vehiculoId}`, { method: 'DELETE', cookie });
    expect(borrarVehiculo.status).toBe(409);
    expect(await borrarVehiculo.json()).toEqual({ error: 'vehiculo_con_ordenes' });
  });

  it('las órdenes siguen a nombre del dueño original tras un traspaso', async () => {
    const { v } = await nuevoVehiculo('TRSP11', 'Dueño Antiguo');
    const o = await json<OrdenDetalle>(await api('/api/ordenes', { method: 'POST', cookie, body: { vehiculoId: v.id, motivoCliente: 'Revisión' } }));
    const nuevo = await json<ClienteDetalle>(
      await api('/api/clientes', { method: 'POST', cookie, body: { tipo: 'persona', nombre: 'Dueño Nuevo', telefono: '987654321' } }),
    );
    await api(`/api/vehiculos/${v.id}`, { method: 'PUT', cookie, body: { clienteId: nuevo.id, patente: 'TRSP11', marca: 'Toyota', modelo: 'Yaris' } });
    const detalle = await json<OrdenDetalle>(await api(`/api/ordenes/${o.id}`, { cookie }));
    expect(detalle.cliente.nombre).toBe('Dueño Antiguo');

    // El dueño antiguo ya no tiene vehículos, pero sí una orden: no se puede borrar.
    const res = await api(`/api/clientes/${detalle.clienteId}`, { method: 'DELETE', cookie });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'cliente_con_ordenes' });
  });
});

describe('fotos', () => {
  // JPEG mínimo (cabecera válida) y un PNG para el rechazo.
  const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9])], { type: 'image/jpeg' });
  const png = () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/jpeg' });

  function formulario(foto: Blob, tipo = 'recepcion') {
    const f = new FormData();
    f.set('foto', foto, 'foto.jpg');
    f.set('miniatura', jpeg(), 'min.jpg');
    f.set('tipo', tipo);
    return f;
  }

  it('sube, sirve con sesión y borra una foto', async () => {
    const o = await json<OrdenDetalle>(await recibir({}));
    const res = await api(`/api/ordenes/${o.id}/fotos`, { method: 'POST', cookie, body: formulario(jpeg()) });
    expect(res.status).toBe(201);
    const conFoto = await json<OrdenDetalle>(res);
    expect(conFoto.fotos).toHaveLength(1);
    const foto = conFoto.fotos[0];
    expect(foto).toMatchObject({ tipo: 'recepcion', bytes: 14 });
    expect(conFoto.eventos[0]?.texto).toBe('Foto agregada (recepción)');

    const imagen = await api(`/api/fotos/${foto?.id}`, { cookie });
    expect(imagen.status).toBe(200);
    expect(imagen.headers.get('content-type')).toBe('image/jpeg');
    expect(imagen.headers.get('cache-control')).toContain('private');
    expect(new Uint8Array(await imagen.arrayBuffer())[0]).toBe(0xff);
    expect((await api(`/api/fotos/${foto?.id}?min=1`, { cookie })).status).toBe(200);
    expect((await api(`/api/fotos/${foto?.id}`)).status).toBe(401);

    const borrada = await json<OrdenDetalle>(await api(`/api/fotos/${foto?.id}`, { method: 'DELETE', cookie }));
    expect(borrada.fotos).toEqual([]);
    expect((await api(`/api/fotos/${foto?.id}`, { cookie })).status).toBe(404);
  });

  it('rechaza archivos que no son JPEG ni WebP aunque digan serlo', async () => {
    const o = await json<OrdenDetalle>(await recibir({}));
    const res = await api(`/api/ordenes/${o.id}/fotos`, { method: 'POST', cookie, body: formulario(png()) });
    expect(res.status).toBe(415);
  });
});
