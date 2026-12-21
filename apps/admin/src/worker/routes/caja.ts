import {
  and,
  asc,
  cierresCaja,
  clientes,
  desc,
  eq,
  gte,
  lt,
  lte,
  movimientosCaja,
  ordenEventos,
  ordenItems,
  ordenes,
  sql,
  vehiculos,
  type BatchItem,
  type CierreCajaFila,
  type Db,
  type SQL,
} from '@zitdcars/db';
import {
  MEDIOS_PAGO,
  NOMBRE_CATEGORIA,
  NOMBRE_MEDIO_PAGO,
  anulacionSchema,
  categoriaMovimientoSchema,
  cierreInputSchema,
  diaChile,
  diaSchema,
  formatearCLP,
  formatearNumeroOrden,
  formatearPatente,
  medioPagoSchema,
  movimientoInputSchema,
  tipoMovimientoSchema,
  totalItems,
  type Cierre,
  type CuentaOrden,
  type DiaCaja,
  type Movimiento,
  type PorCobrar,
  type ResumenCaja,
} from '@zitdcars/shared';
import { Hono, type Context } from 'hono';
import { nuevoId } from '../auth/crypto';
import { contiene, noEncontrado, validarJson } from '../lib/http';
import type { AppEnv } from '../middleware';

const LIMITE_LISTA = 500;
const LIMITE_CSV = 20_000;

const diaCerrado = (c: Context<AppEnv>, dia: string) =>
  c.json({ error: 'dia_cerrado', dia, campos: { fecha: 'La caja de ese día ya está cerrada' } }, 409);

/**
 * Total de ítems y pagos vigentes de una orden, como expresiones SQL. Solo sirven en consultas con
 * joins: con una sola tabla Drizzle no califica las columnas y la correlación se rompe.
 */
const totalOrdenSql = sql<number>`coalesce((select round(sum(${ordenItems.cantidad} * ${ordenItems.precioUnitario})) from ${ordenItems} where ${ordenItems.ordenId} = ${ordenes.id}), 0)`;
const pagadoOrdenSql = sql<number>`coalesce((select sum(${movimientosCaja.monto}) from ${movimientosCaja} where ${movimientosCaja.ordenId} = ${ordenes.id} and ${movimientosCaja.tipo} = 'ingreso' and ${movimientosCaja.anulado} = 0), 0)`;

async function cierreVigente(db: Db, dia: string): Promise<CierreCajaFila | undefined> {
  return db.query.cierresCaja.findFirst({ where: and(eq(cierresCaja.dia, dia), eq(cierresCaja.anulado, false)) });
}

// ---- Movimientos ----

const columnasMovimiento = {
  m: movimientosCaja,
  ordenNumero: ordenes.numero,
  patente: vehiculos.patente,
  cliente: clientes.nombre,
  diaCerrado: sql<number>`exists (select 1 from ${cierresCaja} where ${cierresCaja.dia} = ${movimientosCaja.dia} and ${cierresCaja.anulado} = 0)`,
};

type FilaMovimiento = {
  m: typeof movimientosCaja.$inferSelect;
  ordenNumero: number | null;
  patente: string | null;
  cliente: string | null;
  diaCerrado: number;
};

function aMovimiento({ m, ordenNumero, patente, cliente, diaCerrado }: FilaMovimiento): Movimiento {
  return {
    id: m.id,
    fecha: m.fecha,
    dia: m.dia,
    tipo: m.tipo,
    categoria: m.categoria,
    monto: m.monto,
    medio: m.medio,
    ordenId: m.ordenId,
    orden: m.ordenId && ordenNumero !== null ? { id: m.ordenId, numero: ordenNumero, patente: patente ?? '', cliente: cliente ?? '' } : null,
    concepto: m.concepto,
    anulado: m.anulado,
    motivoAnulacion: m.motivoAnulacion,
    anuladoAt: m.anuladoAt,
    createdAt: m.createdAt,
    diaCerrado: Boolean(diaCerrado),
  };
}

function consultaMovimientos(db: Db, condiciones: SQL[]) {
  return db
    .select(columnasMovimiento)
    .from(movimientosCaja)
    .leftJoin(ordenes, eq(ordenes.id, movimientosCaja.ordenId))
    .leftJoin(vehiculos, eq(vehiculos.id, ordenes.vehiculoId))
    .leftJoin(clientes, eq(clientes.id, ordenes.clienteId))
    .where(condiciones.length ? and(...condiciones) : undefined)
    .orderBy(desc(movimientosCaja.fecha), desc(movimientosCaja.id));
}

async function leerMovimiento(db: Db, id: string): Promise<Movimiento | null> {
  const [fila] = await consultaMovimientos(db, [eq(movimientosCaja.id, id)]).limit(1);
  return fila ? aMovimiento(fila) : null;
}

/** Totales de los movimientos que cumplen las condiciones (todos, no solo la página devuelta). */
async function resumen(db: Db, condiciones: SQL[]): Promise<ResumenCaja> {
  const filas = await db
    .select({
      tipo: movimientosCaja.tipo,
      medio: movimientosCaja.medio,
      anulado: movimientosCaja.anulado,
      monto: sql<number>`coalesce(sum(${movimientosCaja.monto}), 0)`,
      cantidad: sql<number>`count(*)`,
    })
    .from(movimientosCaja)
    .leftJoin(ordenes, eq(ordenes.id, movimientosCaja.ordenId))
    .leftJoin(vehiculos, eq(vehiculos.id, ordenes.vehiculoId))
    .leftJoin(clientes, eq(clientes.id, ordenes.clienteId))
    .where(condiciones.length ? and(...condiciones) : undefined)
    .groupBy(movimientosCaja.tipo, movimientosCaja.medio, movimientosCaja.anulado);

  const porMedio = Object.fromEntries(MEDIOS_PAGO.map((m) => [m, { ingresos: 0, gastos: 0 }])) as ResumenCaja['porMedio'];
  const r: ResumenCaja = { ingresos: 0, gastos: 0, neto: 0, porMedio, cantidad: 0, anulados: 0 };
  for (const f of filas) {
    if (f.anulado) {
      r.anulados += f.cantidad;
      continue;
    }
    r.cantidad += f.cantidad;
    if (f.tipo === 'ingreso') {
      r.ingresos += f.monto;
      porMedio[f.medio].ingresos += f.monto;
    } else {
      r.gastos += f.monto;
      porMedio[f.medio].gastos += f.monto;
    }
  }
  r.neto = r.ingresos - r.gastos;
  return r;
}

type Filtros = { condiciones: SQL[]; error?: string };

/**
 * Filtros del historial: `desde`/`hasta` (días en Chile, inclusive), `tipo`, `medio`,
 * `categoria`, `anulados` (1 = incluirlos), `ordenId` y `q` (concepto, número de orden, patente o cliente).
 */
function filtrosMovimientos(c: Context<AppEnv>): Filtros {
  const condiciones: SQL[] = [];
  const desde = c.req.query('desde');
  const hasta = c.req.query('hasta');
  if (desde) {
    if (!diaSchema.safeParse(desde).success) return { condiciones, error: 'desde' };
    condiciones.push(gte(movimientosCaja.dia, desde));
  }
  if (hasta) {
    if (!diaSchema.safeParse(hasta).success) return { condiciones, error: 'hasta' };
    condiciones.push(lte(movimientosCaja.dia, hasta));
  }
  const tipo = c.req.query('tipo');
  if (tipo) {
    const t = tipoMovimientoSchema.safeParse(tipo);
    if (!t.success) return { condiciones, error: 'tipo' };
    condiciones.push(eq(movimientosCaja.tipo, t.data));
  }
  const medio = c.req.query('medio');
  if (medio) {
    const m = medioPagoSchema.safeParse(medio);
    if (!m.success) return { condiciones, error: 'medio' };
    condiciones.push(eq(movimientosCaja.medio, m.data));
  }
  const categoria = c.req.query('categoria');
  if (categoria) {
    const k = categoriaMovimientoSchema.safeParse(categoria);
    if (!k.success) return { condiciones, error: 'categoria' };
    condiciones.push(eq(movimientosCaja.categoria, k.data));
  }
  if (c.req.query('anulados') !== '1') condiciones.push(eq(movimientosCaja.anulado, false));
  const ordenId = c.req.query('ordenId');
  if (ordenId) condiciones.push(eq(movimientosCaja.ordenId, ordenId));

  const q = (c.req.query('q') ?? '').slice(0, 100).trim();
  if (q) {
    const opciones: SQL[] = [contiene(movimientosCaja.concepto, q), contiene(clientes.nombre, q)];
    const numero = /^(ot-?)?0*(\d{1,6})$/i.exec(q)?.[2];
    if (numero) opciones.push(eq(ordenes.numero, Number(numero)));
    const patente = q.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (patente.length >= 2) opciones.push(contiene(vehiculos.patente, patente));
    condiciones.push(sql`(${sql.join(opciones, sql` or `)})`);
  }
  return { condiciones };
}

// ---- CSV ----

const fechaCsv = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'America/Santiago',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Campo CSV: comillas si hace falta y sin fórmulas (Excel ejecuta celdas que empiezan con = + - @). */
function campoCsv(valor: string | number | null): string {
  if (valor === null) return '';
  if (typeof valor === 'number') return String(valor);
  let v = valor;
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function movimientosCsv(movimientos: Movimiento[]): string {
  const encabezado = ['Fecha', 'Tipo', 'Categoría', 'Concepto', 'Orden', 'Patente', 'Cliente', 'Medio', 'Monto', 'Estado', 'Motivo de anulación'];
  const filas = movimientos.map((m) =>
    [
      fechaCsv.format(new Date(m.fecha)).replace(',', ''),
      m.tipo === 'ingreso' ? 'Ingreso' : 'Gasto',
      NOMBRE_CATEGORIA[m.categoria],
      m.concepto,
      m.orden ? formatearNumeroOrden(m.orden.numero) : null,
      m.orden ? formatearPatente(m.orden.patente) : null,
      m.orden?.cliente ?? null,
      NOMBRE_MEDIO_PAGO[m.medio],
      m.monto,
      m.anulado ? 'Anulado' : 'Vigente',
      m.motivoAnulacion,
    ]
      .map(campoCsv)
      .join(';'),
  );
  // BOM + ";" para que Excel en español lo abra con tildes y en columnas.
  return `\uFEFF${[encabezado.join(';'), ...filas].join('\r\n')}\r\n`;
}

// ---- Rutas ----

export const cajaRoutes = new Hono<AppEnv>();

cajaRoutes.get('/movimientos', async (c) => {
  const db = c.get('db');
  const { condiciones, error } = filtrosMovimientos(c);
  if (error) return c.json({ error: 'datos_invalidos', campos: { [error]: 'Filtro no válido' } }, 400);
  const [filas, totales] = await Promise.all([consultaMovimientos(db, condiciones).limit(LIMITE_LISTA + 1), resumen(db, condiciones)]);
  return c.json({
    movimientos: filas.slice(0, LIMITE_LISTA).map(aMovimiento),
    resumen: totales,
    truncado: filas.length > LIMITE_LISTA,
  });
});

cajaRoutes.get('/movimientos.csv', async (c) => {
  const db = c.get('db');
  const { condiciones, error } = filtrosMovimientos(c);
  if (error) return c.json({ error: 'datos_invalidos', campos: { [error]: 'Filtro no válido' } }, 400);
  const filas = await consultaMovimientos(db, condiciones).limit(LIMITE_CSV);
  const desde = c.req.query('desde');
  const hasta = c.req.query('hasta');
  const nombre = `caja${desde ? `_${desde}` : ''}${hasta && hasta !== desde ? `_a_${hasta}` : ''}.csv`;
  return c.body(movimientosCsv(filas.map(aMovimiento)), 200, {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="${nombre}"`,
    'cache-control': 'no-store',
  });
});

cajaRoutes.post('/movimientos', async (c) => {
  const db = c.get('db');
  const v = await validarJson(c, movimientoInputSchema);
  if (!v.ok) return v.res;
  const datos = v.data;
  const dia = diaChile(datos.fecha);

  if (datos.ordenId) {
    const orden = await db.query.ordenes.findFirst({ columns: { id: true, estado: true }, where: eq(ordenes.id, datos.ordenId) });
    if (!orden) return c.json({ error: 'datos_invalidos', campos: { ordenId: 'La orden no existe' } }, 400);
    if (orden.estado === 'cancelada') return c.json({ error: 'orden_cancelada', campos: { ordenId: 'La orden está cancelada' } }, 409);
  }
  if (await cierreVigente(db, dia)) return diaCerrado(c, dia);

  const id = nuevoId();
  const ahora = new Date().toISOString();
  const operaciones: BatchItem<'sqlite'>[] = [
    db.insert(movimientosCaja).values({
      id,
      fecha: datos.fecha,
      dia,
      tipo: datos.tipo,
      categoria: datos.categoria,
      monto: datos.monto,
      medio: datos.medio,
      ordenId: datos.ordenId,
      concepto: datos.concepto,
      createdAt: ahora,
    }),
  ];
  if (datos.ordenId) {
    const texto =
      datos.tipo === 'ingreso'
        ? `${datos.categoria === 'abono' ? 'Abono' : 'Pago'} de ${formatearCLP(datos.monto)} (${NOMBRE_MEDIO_PAGO[datos.medio].toLowerCase()})`
        : `Gasto en repuestos: ${formatearCLP(datos.monto)}${datos.concepto ? ` · ${datos.concepto}` : ''}`;
    operaciones.push(db.insert(ordenEventos).values({ id: nuevoId(), ordenId: datos.ordenId, tipo: 'pago', texto, createdAt: ahora }));
  }
  await db.batch(operaciones as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
  return c.json(await leerMovimiento(db, id), 201);
});

cajaRoutes.post('/movimientos/:id/anular', async (c) => {
  const db = c.get('db');
  const m = await db.query.movimientosCaja.findFirst({ where: eq(movimientosCaja.id, c.req.param('id')) });
  if (!m) return noEncontrado(c);
  const v = await validarJson(c, anulacionSchema);
  if (!v.ok) return v.res;
  if (m.anulado) return c.json({ error: 'ya_anulado' }, 409);
  if (await cierreVigente(db, m.dia)) return diaCerrado(c, m.dia);

  const ahora = new Date().toISOString();
  const operaciones: BatchItem<'sqlite'>[] = [
    db
      .update(movimientosCaja)
      .set({ anulado: true, motivoAnulacion: v.data.motivo, anuladoAt: ahora })
      .where(and(eq(movimientosCaja.id, m.id), eq(movimientosCaja.anulado, false))),
  ];
  if (m.ordenId) {
    const que = m.tipo === 'ingreso' ? (m.categoria === 'abono' ? 'abono' : 'pago') : 'gasto';
    operaciones.push(
      db.insert(ordenEventos).values({
        id: nuevoId(),
        ordenId: m.ordenId,
        tipo: 'pago',
        texto: `Anulado: ${que} de ${formatearCLP(m.monto)}. Motivo: ${v.data.motivo}`,
        createdAt: ahora,
      }),
    );
  }
  await db.batch(operaciones as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
  return c.json(await leerMovimiento(db, m.id));
});

// ---- Día y cierre ----

const aCierre = (f: CierreCajaFila): Cierre => ({ ...f });

async function diaCaja(db: Db, dia: string): Promise<DiaCaja> {
  const condiciones = [eq(movimientosCaja.dia, dia)];
  const [filas, totales, cierres, anterior] = await Promise.all([
    consultaMovimientos(db, condiciones).limit(LIMITE_CSV),
    resumen(db, condiciones),
    db.query.cierresCaja.findMany({ where: eq(cierresCaja.dia, dia), orderBy: desc(cierresCaja.createdAt) }),
    db.query.cierresCaja.findFirst({
      columns: { efectivoContado: true },
      where: and(lt(cierresCaja.dia, dia), eq(cierresCaja.anulado, false)),
      orderBy: desc(cierresCaja.dia),
    }),
  ]);
  const vigente = cierres.find((x) => !x.anulado);
  return {
    dia,
    movimientos: filas.map(aMovimiento),
    resumen: totales,
    cierre: vigente ? aCierre(vigente) : null,
    cierresAnulados: cierres.filter((x) => x.anulado).map(aCierre),
    fondoSugerido: anterior?.efectivoContado ?? 0,
  };
}

const diaInvalido = (c: Context<AppEnv>) => c.json({ error: 'datos_invalidos', campos: { dia: 'Fecha no válida' } }, 400);

cajaRoutes.get('/dia/:dia', async (c) => {
  const dia = c.req.param('dia');
  if (!diaSchema.safeParse(dia).success) return diaInvalido(c);
  return c.json(await diaCaja(c.get('db'), dia));
});

cajaRoutes.post('/cierres', async (c) => {
  const db = c.get('db');
  const v = await validarJson(c, cierreInputSchema);
  if (!v.ok) return v.res;
  const { dia, fondoInicial, efectivoContado, nota } = v.data;
  if (dia > diaChile()) return c.json({ error: 'datos_invalidos', campos: { dia: 'No se puede cerrar un día futuro' } }, 400);
  if (await cierreVigente(db, dia)) return diaCerrado(c, dia);

  const totales = await resumen(db, [eq(movimientosCaja.dia, dia), eq(movimientosCaja.anulado, false)]);
  const ingresosEfectivo = totales.porMedio.efectivo.ingresos;
  const gastosEfectivo = totales.porMedio.efectivo.gastos;
  const efectivoEsperado = fondoInicial + ingresosEfectivo - gastosEfectivo;
  try {
    await db.insert(cierresCaja).values({
      id: nuevoId(),
      dia,
      fondoInicial,
      ingresosEfectivo,
      gastosEfectivo,
      efectivoEsperado,
      efectivoContado,
      diferencia: efectivoContado - efectivoEsperado,
      nota,
    });
  } catch {
    // Índice único parcial: otro cierre del mismo día entró primero.
    return diaCerrado(c, dia);
  }
  return c.json(await diaCaja(db, dia), 201);
});

cajaRoutes.post('/cierres/:id/anular', async (c) => {
  const db = c.get('db');
  const cierre = await db.query.cierresCaja.findFirst({ where: eq(cierresCaja.id, c.req.param('id')) });
  if (!cierre) return noEncontrado(c);
  const v = await validarJson(c, anulacionSchema);
  if (!v.ok) return v.res;
  if (cierre.anulado) return c.json({ error: 'ya_anulado' }, 409);
  await db
    .update(cierresCaja)
    .set({ anulado: true, motivoAnulacion: v.data.motivo, anuladoAt: new Date().toISOString() })
    .where(eq(cierresCaja.id, cierre.id));
  return c.json(await diaCaja(db, cierre.dia));
});

// ---- Por cobrar ----

/** Órdenes no canceladas con saldo pendiente: primero las ya entregadas (deudas), luego las activas. */
cajaRoutes.get('/por-cobrar', async (c) => {
  const db = c.get('db');
  const filas = await db
    .select({
      id: ordenes.id,
      numero: ordenes.numero,
      estado: ordenes.estado,
      patente: vehiculos.patente,
      marca: vehiculos.marca,
      modelo: vehiculos.modelo,
      cliente: clientes.nombre,
      telefono: clientes.telefono,
      ingresoAt: ordenes.ingresoAt,
      entregadoAt: ordenes.entregadoAt,
      total: totalOrdenSql,
      pagado: pagadoOrdenSql,
    })
    .from(ordenes)
    .innerJoin(vehiculos, eq(vehiculos.id, ordenes.vehiculoId))
    .innerJoin(clientes, eq(clientes.id, ordenes.clienteId))
    .where(and(sql`${ordenes.estado} != 'cancelada'`, sql`${totalOrdenSql} > ${pagadoOrdenSql}`))
    .orderBy(sql`case when ${ordenes.estado} = 'entregado' then 0 else 1 end`, asc(ordenes.numero))
    .limit(500);

  const body: PorCobrar[] = filas.map((f) => ({
    id: f.id,
    numero: f.numero,
    estado: f.estado,
    patente: f.patente,
    vehiculo: [f.marca, f.modelo].filter(Boolean).join(' '),
    cliente: f.cliente,
    telefono: f.telefono,
    total: f.total,
    pagado: f.pagado,
    saldo: f.total - f.pagado,
    ingresoAt: f.ingresoAt,
    entregadoAt: f.entregadoAt,
  }));
  return c.json({ ordenes: body, total: body.reduce((s, o) => s + o.saldo, 0) });
});

// ---- Cuenta de una orden (montado en /api/ordenes) ----

export const cuentaOrdenRoutes = new Hono<AppEnv>();

cuentaOrdenRoutes.get('/:id/cuenta', async (c) => {
  const db = c.get('db');
  const id = c.req.param('id');
  // Ojo: no usar totalOrdenSql aquí. En un select de una sola tabla Drizzle omite el nombre de la
  // tabla en las columnas y la subconsulta correlacionada compara la columna equivocada.
  const orden = await db.query.ordenes.findFirst({
    columns: { id: true },
    where: eq(ordenes.id, id),
    with: { items: { columns: { cantidad: true, precioUnitario: true } } },
  });
  if (!orden) return noEncontrado(c);
  const total = totalItems(orden.items);
  const movimientos = (await consultaMovimientos(db, [eq(movimientosCaja.ordenId, id)]).limit(LIMITE_LISTA)).map(aMovimiento);
  const vigentes = movimientos.filter((m) => !m.anulado);
  const pagado = vigentes.filter((m) => m.tipo === 'ingreso').reduce((s, m) => s + m.monto, 0);
  const gastos = vigentes.filter((m) => m.tipo === 'gasto').reduce((s, m) => s + m.monto, 0);
  const cuenta: CuentaOrden = { total, pagado, saldo: total - pagado, gastos, movimientos };
  return c.json(cuenta);
});

