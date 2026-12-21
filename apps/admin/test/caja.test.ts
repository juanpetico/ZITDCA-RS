import {
  diaChile,
  type ClienteDetalle,
  type CuentaOrden,
  type DiaCaja,
  type Movimiento,
  type MovimientosResponse,
  type OrdenDetalle,
  type VehiculoDetalle,
} from '@zitdcars/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, cookieDe, crearUsuario, login } from './helpers';

let cookie: string;
let vehiculoId: string;

const json = async <T>(res: Response) => (await res.json()) as T;
const post = (path: string, body: unknown) => api(path, { method: 'POST', cookie, body });
const get = (path: string) => api(path, { cookie });

/** Orden con un ítem del monto dado. */
async function nuevaOrden(monto: number) {
  const o = await json<OrdenDetalle>(await post('/api/ordenes', { vehiculoId, motivoCliente: 'Mantención general' }));
  await post(`/api/ordenes/${o.id}/items`, { tipo: 'mano_obra', descripcion: 'Mano de obra', cantidad: 1, precioUnitario: monto });
  return o;
}

const ingreso = (ordenId: string, monto: number, extra: Record<string, unknown> = {}) =>
  post('/api/caja/movimientos', { tipo: 'ingreso', categoria: 'abono', monto, medio: 'efectivo', ordenId, ...extra });

beforeAll(async () => {
  await crearUsuario();
  cookie = cookieDe(await login('10.5.0.1'));
  const c = await json<ClienteDetalle>(await post('/api/clientes', { tipo: 'persona', nombre: 'Paula Soto Ríos', telefono: '912345678' }));
  const v = await json<VehiculoDetalle>(await post('/api/vehiculos', { clienteId: c.id, patente: 'CAJA12', marca: 'Toyota', modelo: 'Yaris' }));
  vehiculoId = v.id;
});

describe('caja: movimientos', () => {
  it('exige sesión', async () => {
    expect((await api('/api/caja/movimientos')).status).toBe(401);
    expect((await api('/api/caja/por-cobrar')).status).toBe(401);
  });

  it('valida categoría, orden y concepto según el tipo', async () => {
    const sinOrden = await post('/api/caja/movimientos', { tipo: 'ingreso', categoria: 'abono', monto: 1000, medio: 'efectivo' });
    expect(sinOrden.status).toBe(400);
    expect((await json<{ campos: Record<string, string> }>(sinOrden)).campos).toHaveProperty('ordenId');

    const cruzada = await post('/api/caja/movimientos', { tipo: 'gasto', categoria: 'abono', monto: 1000, medio: 'efectivo' });
    expect((await json<{ campos: Record<string, string> }>(cruzada)).campos).toHaveProperty('categoria');

    const otroSinConcepto = await post('/api/caja/movimientos', { tipo: 'gasto', categoria: 'otro', monto: 1000, medio: 'efectivo' });
    expect((await json<{ campos: Record<string, string> }>(otroSinConcepto)).campos).toHaveProperty('concepto');

    const cero = await post('/api/caja/movimientos', { tipo: 'gasto', categoria: 'repuesto_stock', monto: 0, medio: 'efectivo' });
    expect(cero.status).toBe(400);

    const futuro = await post('/api/caja/movimientos', {
      tipo: 'gasto',
      categoria: 'repuesto_stock',
      monto: 1000,
      medio: 'efectivo',
      fecha: new Date(Date.now() + 86_400_000).toISOString(),
    });
    expect((await json<{ campos: Record<string, string> }>(futuro)).campos).toHaveProperty('fecha');
  });

  it('acepta montos con puntos ("45.000") y guarda el día en hora de Chile', async () => {
    // 02:30 UTC del 1 de diciembre = 23:30 del 30 de noviembre en Chile (verano, UTC-3).
    const res = await post('/api/caja/movimientos', {
      tipo: 'gasto',
      categoria: 'repuesto_stock',
      monto: '45.000',
      medio: 'transferencia',
      concepto: 'Filtros de aceite',
      fecha: '2026-12-01T02:30:00.000Z',
    });
    expect(res.status).toBe(201);
    const m = await json<Movimiento>(res);
    expect(m).toMatchObject({ monto: 45000, dia: '2026-11-30', orden: null, anulado: false });
  });

  it('pagos y abonos descuentan el saldo de la orden y quedan en la bitácora', async () => {
    const o = await nuevaOrden(100000);
    expect((await ingreso(o.id, 30000)).status).toBe(201);
    await ingreso(o.id, 70000, { categoria: 'pago_ot', medio: 'debito' });
    await post('/api/caja/movimientos', { tipo: 'gasto', categoria: 'repuesto_ot', monto: 25000, medio: 'efectivo', ordenId: o.id, concepto: 'Pastillas' });

    const cuenta = await json<CuentaOrden>(await get(`/api/ordenes/${o.id}/cuenta`));
    expect(cuenta).toMatchObject({ total: 100000, pagado: 100000, saldo: 0, gastos: 25000 });
    expect(cuenta.movimientos).toHaveLength(3);
    expect(cuenta.movimientos[0]!.orden).toMatchObject({ numero: o.numero, patente: 'CAJA12', cliente: 'Paula Soto Ríos' });

    const detalle = await json<OrdenDetalle>(await get(`/api/ordenes/${o.id}`));
    const textos = detalle.eventos.filter((e) => e.tipo === 'pago').map((e) => e.texto);
    expect(textos).toContain('Abono de $30.000 (efectivo)');
    expect(textos).toContain('Pago de $70.000 (débito)');
    expect(textos.some((t) => t.startsWith('Gasto en repuestos: $25.000'))).toBe(true);
  });

  it('anular: exige motivo, no se repite, devuelve el saldo y deja rastro', async () => {
    const o = await nuevaOrden(50000);
    const m = await json<Movimiento>(await ingreso(o.id, 50000, { categoria: 'pago_ot' }));
    expect((await post(`/api/caja/movimientos/${m.id}/anular`, { motivo: '' })).status).toBe(400);

    const anulado = await json<Movimiento>(await post(`/api/caja/movimientos/${m.id}/anular`, { motivo: 'Se cobró dos veces' }));
    expect(anulado).toMatchObject({ anulado: true, motivoAnulacion: 'Se cobró dos veces' });
    expect((await post(`/api/caja/movimientos/${m.id}/anular`, { motivo: 'otra vez' })).status).toBe(409);

    const cuenta = await json<CuentaOrden>(await get(`/api/ordenes/${o.id}/cuenta`));
    expect(cuenta).toMatchObject({ pagado: 0, saldo: 50000 });
    // El movimiento anulado sigue en la cuenta (nunca se borra).
    expect(cuenta.movimientos[0]).toMatchObject({ id: m.id, anulado: true });
    const detalle = await json<OrdenDetalle>(await get(`/api/ordenes/${o.id}`));
    expect(detalle.eventos[0]!.texto).toBe('Anulado: pago de $50.000. Motivo: Se cobró dos veces');
  });

  it('no acepta movimientos para una orden cancelada', async () => {
    const o = await nuevaOrden(10000);
    await api(`/api/ordenes/${o.id}`, { method: 'PATCH', cookie, body: { estado: 'cancelada' } });
    expect((await ingreso(o.id, 5000)).status).toBe(409);
  });
});

describe('caja: historial y CSV', () => {
  it('filtra por período, tipo y medio, con totales de todo el filtro', async () => {
    const base = { categoria: 'repuesto_stock', concepto: 'Aceite' };
    await post('/api/caja/movimientos', { ...base, tipo: 'gasto', monto: 1000, medio: 'efectivo', fecha: '2026-10-10T15:00:00.000Z' });
    await post('/api/caja/movimientos', { ...base, tipo: 'gasto', monto: 2000, medio: 'credito', fecha: '2026-10-11T15:00:00.000Z' });
    await post('/api/caja/movimientos', { ...base, tipo: 'gasto', monto: 4000, medio: 'efectivo', fecha: '2026-10-20T15:00:00.000Z' });

    const r = await json<MovimientosResponse>(await get('/api/caja/movimientos?desde=2026-10-10&hasta=2026-10-11'));
    expect(r.movimientos.map((m) => m.monto)).toEqual([2000, 1000]);
    expect(r.resumen).toMatchObject({ gastos: 3000, ingresos: 0, neto: -3000, cantidad: 2 });
    expect(r.resumen.porMedio.credito.gastos).toBe(2000);

    const efectivo = await json<MovimientosResponse>(await get('/api/caja/movimientos?desde=2026-10-01&hasta=2026-10-31&medio=efectivo'));
    expect(efectivo.resumen.gastos).toBe(5000);

    expect((await get('/api/caja/movimientos?desde=10-10-2026')).status).toBe(400);
  });

  it('los anulados se ocultan salvo que se pidan', async () => {
    const m = await json<Movimiento>(
      await post('/api/caja/movimientos', { tipo: 'ingreso', categoria: 'otro', concepto: 'Venta de neumático usado', monto: 15000, medio: 'efectivo', fecha: '2026-09-05T15:00:00.000Z' }),
    );
    await post(`/api/caja/movimientos/${m.id}/anular`, { motivo: 'Error de digitación' });
    const sin = await json<MovimientosResponse>(await get('/api/caja/movimientos?desde=2026-09-05&hasta=2026-09-05'));
    expect(sin.movimientos).toHaveLength(0);
    const con = await json<MovimientosResponse>(await get('/api/caja/movimientos?desde=2026-09-05&hasta=2026-09-05&anulados=1'));
    expect(con.movimientos).toHaveLength(1);
    expect(con.resumen).toMatchObject({ ingresos: 0, anulados: 1 });
  });

  it('exporta CSV para Excel (BOM, punto y coma) y neutraliza fórmulas', async () => {
    await post('/api/caja/movimientos', {
      tipo: 'gasto',
      categoria: 'otro',
      concepto: '=HYPERLINK("x"); peligro',
      monto: 3000,
      medio: 'efectivo',
      fecha: '2026-08-08T15:00:00.000Z',
    });
    const res = await get('/api/caja/movimientos.csv?desde=2026-08-08&hasta=2026-08-08');
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(res.headers.get('content-disposition')).toContain('caja_2026-08-08.csv');
    const bytes = new Uint8Array(await res.arrayBuffer());
    // res.text() quita el BOM; se revisan los bytes.
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const [encabezado, fila] = new TextDecoder().decode(bytes).trim().split('\r\n');
    expect(encabezado).toBe('Fecha;Tipo;Categoría;Concepto;Orden;Patente;Cliente;Medio;Monto;Estado;Motivo de anulación');
    expect(fila).toBe(`08-08-2026 11:00;Gasto;Otro;"'=HYPERLINK(""x""); peligro";;;;Efectivo;3000;Vigente;`);
  });
});

describe('caja: cierre diario', () => {
  const dia = '2026-07-15';
  const fecha = (hora: string) => `${dia}T${hora}:00.000Z`;

  it('calcula el efectivo esperado y la diferencia; bloquea el día cerrado', async () => {
    const o = await nuevaOrden(80000);
    await ingreso(o.id, 50000, { fecha: fecha('14:00') });
    await ingreso(o.id, 30000, { medio: 'transferencia', fecha: fecha('15:00') });
    await post('/api/caja/movimientos', { tipo: 'gasto', categoria: 'repuesto_stock', monto: 8000, medio: 'efectivo', fecha: fecha('16:00') });

    const antes = await json<DiaCaja>(await get(`/api/caja/dia/${dia}`));
    expect(antes).toMatchObject({ cierre: null, fondoSugerido: 0 });
    expect(antes.resumen).toMatchObject({ ingresos: 80000, gastos: 8000 });

    const res = await post('/api/caja/cierres', { dia, fondoInicial: '20.000', efectivoContado: 61000, nota: 'Faltan mil' });
    expect(res.status).toBe(201);
    const cerrado = await json<DiaCaja>(res);
    expect(cerrado.cierre).toMatchObject({
      fondoInicial: 20000,
      ingresosEfectivo: 50000,
      gastosEfectivo: 8000,
      efectivoEsperado: 62000,
      efectivoContado: 61000,
      diferencia: -1000,
    });

    // Los movimientos del día avisan que está cerrado (la SPA oculta "Anular").
    const hist = await json<MovimientosResponse>(await get(`/api/caja/movimientos?desde=${dia}&hasta=${dia}`));
    expect(hist.movimientos.every((x) => x.diaCerrado)).toBe(true);
    expect(antes.movimientos.every((x) => !x.diaCerrado)).toBe(true);

    // Día cerrado: ni movimientos nuevos, ni anulaciones, ni otro cierre.
    expect((await ingreso(o.id, 1000, { fecha: fecha('17:00') })).status).toBe(409);
    const m = antes.movimientos[0]!;
    expect((await post(`/api/caja/movimientos/${m.id}/anular`, { motivo: 'No corresponde' })).status).toBe(409);
    expect((await post('/api/caja/cierres', { dia, fondoInicial: 0, efectivoContado: 0 })).status).toBe(409);

    // El día siguiente sugiere como fondo lo contado.
    const siguiente = await json<DiaCaja>(await get('/api/caja/dia/2026-07-16'));
    expect(siguiente.fondoSugerido).toBe(61000);
  });

  it('anular el cierre reabre el día y queda en el historial', async () => {
    const d = await json<DiaCaja>(await get(`/api/caja/dia/${dia}`));
    const reabierto = await json<DiaCaja>(await post(`/api/caja/cierres/${d.cierre!.id}/anular`, { motivo: 'Se contó mal' }));
    expect(reabierto.cierre).toBeNull();
    expect(reabierto.cierresAnulados).toHaveLength(1);
    expect((await post('/api/caja/movimientos', { tipo: 'gasto', categoria: 'repuesto_stock', monto: 500, medio: 'efectivo', fecha: fecha('18:00') })).status).toBe(201);
    const otra = await json<DiaCaja>(await post('/api/caja/cierres', { dia, fondoInicial: 20000, efectivoContado: 61500 }));
    expect(otra.cierre).toMatchObject({ efectivoEsperado: 61500, diferencia: 0 });
  });

  it('no permite cerrar un día futuro', async () => {
    const manana = diaChile(new Date(Date.now() + 2 * 86_400_000));
    expect((await post('/api/caja/cierres', { dia: manana, fondoInicial: 0, efectivoContado: 0 })).status).toBe(400);
  });
});

describe('caja: por cobrar', () => {
  it('lista las órdenes con saldo, primero las entregadas', async () => {
    const activa = await nuevaOrden(40000);
    await ingreso(activa.id, 10000);
    const entregada = await nuevaOrden(20000);
    await api(`/api/ordenes/${entregada.id}`, { method: 'PATCH', cookie, body: { estado: 'entregado' } });
    const pagada = await nuevaOrden(5000);
    await ingreso(pagada.id, 5000, { categoria: 'pago_ot' });

    const r = await json<{ ordenes: { id: string; saldo: number; estado: string }[]; total: number }>(await get('/api/caja/por-cobrar'));
    const ids = r.ordenes.map((o) => o.id);
    expect(ids).not.toContain(pagada.id);
    expect(ids.indexOf(entregada.id)).toBeLessThan(ids.indexOf(activa.id));
    expect(r.ordenes.find((o) => o.id === activa.id)!.saldo).toBe(30000);
    expect(r.total).toBe(r.ordenes.reduce((s, o) => s + o.saldo, 0));
  });
});
