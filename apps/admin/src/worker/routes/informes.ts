import {
  and,
  asc,
  clientes,
  desc,
  eq,
  fotos,
  inArray,
  informes,
  ne,
  ordenEventos,
  ordenItems,
  ordenes,
  type Db,
  type InformeFila,
  type OpcionesInformeFila,
  type SQL,
} from '@zitdcars/db';
import {
  DIAS_INFORME,
  NOMBRE_ESTADO,
  TALLER,
  diaChile,
  enlaceInformeInputSchema,
  filtroHistorialSchema,
  formatearNumeroOrden,
  formatearPatente,
  opcionesInformeSchema,
  totalItems,
  type EnlaceInforme,
  type Informe,
  type OrdenInforme,
  type TipoInforme,
} from '@zitdcars/shared';
import { Hono, type Context } from 'hono';
import { nuevoId, randomToken, sha256Hex } from '../auth/crypto';
import { cabecerasCsv, documentoCsv, fechaCsv } from '../lib/csv';
import { noEncontrado, validarJson } from '../lib/http';
import { dentroDelLimite } from '../lib/limite';
import { ipCliente, type AppEnv } from '../middleware';

const DIA = 24 * 60 * 60 * 1000;
const DIEZ_MIN = 10 * 60 * 1000;
const MAX_ORDENES = 500;

/** Qué informe armar: el historial filtrado de un cliente o la entrega de una orden. */
type Pedido = { clienteId: string; ordenId: string | null; opciones: OpcionesInformeFila };

const fechaLarga = (iso: string) =>
  new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago' }).format(new Date(iso));

/** Órdenes del informe con lo necesario. No incluye canceladas. */
async function ordenesDelPedido(db: Db, p: Pedido) {
  const condiciones: SQL[] = [eq(ordenes.clienteId, p.clienteId), ne(ordenes.estado, 'cancelada')];
  if (p.ordenId) condiciones.push(eq(ordenes.id, p.ordenId));
  if (p.opciones.vehiculoIds?.length) condiciones.push(inArray(ordenes.vehiculoId, p.opciones.vehiculoIds));
  const filas = await db.query.ordenes.findMany({
    where: and(...condiciones),
    orderBy: desc(ordenes.numero),
    limit: MAX_ORDENES,
    with: {
      vehiculo: { columns: { patente: true, marca: true, modelo: true, anio: true } },
      items: { orderBy: asc(ordenItems.createdAt), columns: { tipo: true, descripcion: true, cantidad: true, precioUnitario: true } },
      fotos: { where: inArray(fotos.tipo, ['antes', 'despues']), orderBy: asc(fotos.createdAt), columns: { id: true, tipo: true } },
    },
  });
  // El rango de fechas se compara con el día en Chile de la fecha de ingreso.
  return filas.filter((o) => ordenIncluida(o, p));
}

type FilaOrden = Awaited<ReturnType<typeof ordenesDelPedido>>[number];

/** ¿La orden entra en el informe? Mismas reglas que `ordenesDelPedido`, para una sola orden. */
function ordenIncluida(
  o: { id: string; clienteId: string; vehiculoId: string; estado: string; ingresoAt: string },
  p: Pedido,
): boolean {
  if (o.clienteId !== p.clienteId || o.estado === 'cancelada') return false;
  if (p.ordenId && o.id !== p.ordenId) return false;
  if (p.opciones.vehiculoIds?.length && !p.opciones.vehiculoIds.includes(o.vehiculoId)) return false;
  const dia = diaChile(o.ingresoAt);
  return (!p.opciones.desde || dia >= p.opciones.desde) && (!p.opciones.hasta || dia <= p.opciones.hasta);
}

/** Arma el informe. `publico` recorta datos personales (nombre de pila, sin teléfono). */
async function armarInforme(db: Db, tipo: TipoInforme, p: Pedido, publico: boolean, expiraAt: string | null): Promise<Informe | null> {
  const cliente = await db.query.clientes.findFirst({ columns: { nombre: true, tipo: true, telefono: true }, where: eq(clientes.id, p.clienteId) });
  if (!cliente) return null;
  const filas = await ordenesDelPedido(db, p);
  const { precios, fotos: conFotos, km } = p.opciones;

  const lista: OrdenInforme[] = filas.map((o: FilaOrden) => ({
    numero: o.numero,
    estado: o.estado,
    vehiculo: o.vehiculo,
    ingresoAt: o.ingresoAt,
    entregadoAt: o.entregadoAt,
    km: km ? o.km : null,
    motivoCliente: o.motivoCliente,
    items: o.items.map((i) => ({ tipo: i.tipo, descripcion: i.descripcion, cantidad: i.cantidad, precioUnitario: precios ? i.precioUnitario : null })),
    total: precios ? totalItems(o.items) : null,
    fotos: conFotos ? o.fotos.map((f) => ({ id: f.id, tipo: f.tipo as 'antes' | 'despues' })) : [],
    proximaRevision: o.proximaRevision,
  }));

  const vehiculos = new Map<string, Informe['vehiculos'][number]>();
  for (const o of filas) vehiculos.set(o.vehiculo.patente, o.vehiculo);

  return {
    tipo,
    taller: TALLER,
    cliente: {
      nombre: publico && cliente.tipo === 'persona' ? (cliente.nombre.split(/\s+/)[0] ?? '') : cliente.nombre,
      tipo: cliente.tipo,
      telefono: publico ? null : cliente.telefono,
    },
    vehiculos: [...vehiculos.values()],
    desde: p.opciones.desde,
    hasta: p.opciones.hasta,
    opciones: { precios, fotos: conFotos, km },
    ordenes: lista,
    total: precios ? lista.reduce((s, o) => s + (o.total ?? 0), 0) : null,
    generadoAt: new Date().toISOString(),
    expiraAt,
  };
}

/** Una fila por ítem (o una por orden si no tiene ítems). */
function informeCsv(inf: Informe): string {
  const { precios, km } = inf.opciones;
  const encabezado = [
    'Orden',
    'Ingreso',
    'Entrega',
    'Patente',
    'Vehículo',
    ...(km ? ['Km'] : []),
    'Estado',
    'Motivo',
    'Tipo',
    'Trabajo o repuesto',
    'Cantidad',
    ...(precios ? ['Precio unitario', 'Subtotal'] : []),
  ];
  const filas: (string | number | null)[][] = [];
  for (const o of inf.ordenes) {
    const base = [
      formatearNumeroOrden(o.numero),
      fechaCsv(o.ingresoAt),
      o.entregadoAt ? fechaCsv(o.entregadoAt) : null,
      formatearPatente(o.vehiculo.patente),
      [o.vehiculo.marca, o.vehiculo.modelo, o.vehiculo.anio].filter(Boolean).join(' '),
      ...(km ? [o.km] : []),
      NOMBRE_ESTADO[o.estado],
      o.motivoCliente,
    ];
    if (o.items.length === 0) filas.push([...base, null, null, null, ...(precios ? [null, null] : [])]);
    for (const i of o.items) {
      filas.push([
        ...base,
        i.tipo === 'mano_obra' ? 'Mano de obra' : 'Repuesto',
        i.descripcion,
        i.cantidad,
        ...(precios ? [i.precioUnitario, Math.round(i.cantidad * (i.precioUnitario ?? 0))] : []),
      ]);
    }
  }
  return documentoCsv(encabezado, filas);
}

const nombreCsv = (inf: Informe) => {
  const patente = inf.vehiculos.length === 1 ? `_${inf.vehiculos[0]!.patente}` : '';
  return `historial${patente}_${diaChile()}.csv`;
};

/** Filtro del historial desde la query string. */
function leerFiltro(c: Context<AppEnv>) {
  return filtroHistorialSchema.safeParse(c.req.query());
}

const datosInvalidos = (c: Context<AppEnv>, issues: { path: PropertyKey[]; message: string }[]) => {
  const campos: Record<string, string> = {};
  for (const i of issues) campos[String(i.path[0] ?? '_')] ??= i.message;
  return c.json({ error: 'datos_invalidos', campos }, 400);
};

// ---- Rutas con sesión: /api/informes ----

export const informesRoutes = new Hono<AppEnv>();

informesRoutes.get('/historial', async (c) => {
  const f = leerFiltro(c);
  if (!f.success) return datosInvalidos(c, f.error.issues);
  const { clienteId, vehiculoIds, desde, hasta, precios, fotos: conFotos, km } = f.data;
  const inf = await armarInforme(c.get('db'), 'historial', { clienteId, ordenId: null, opciones: { vehiculoIds, desde, hasta, precios, fotos: conFotos, km } }, false, null);
  return inf ? c.json(inf) : noEncontrado(c);
});

informesRoutes.get('/historial.csv', async (c) => {
  const f = leerFiltro(c);
  if (!f.success) return datosInvalidos(c, f.error.issues);
  const { clienteId, vehiculoIds, desde, hasta, precios, km } = f.data;
  const inf = await armarInforme(c.get('db'), 'historial', { clienteId, ordenId: null, opciones: { vehiculoIds, desde, hasta, precios, fotos: false, km } }, false, null);
  if (!inf) return noEncontrado(c);
  return c.body(informeCsv(inf), 200, cabecerasCsv(nombreCsv(inf)));
});

informesRoutes.get('/entrega/:ordenId', async (c) => {
  const db = c.get('db');
  const o = await db.query.ordenes.findFirst({ columns: { id: true, clienteId: true }, where: eq(ordenes.id, c.req.param('ordenId')) });
  if (!o) return noEncontrado(c);
  const op = opcionesInformeSchema.safeParse(c.req.query());
  if (!op.success) return datosInvalidos(c, op.error.issues);
  const inf = await armarInforme(db, 'entrega', { clienteId: o.clienteId, ordenId: o.id, opciones: { ...op.data, vehiculoIds: null, desde: null, hasta: null } }, false, null);
  return inf ? c.json(inf) : noEncontrado(c);
});

/**
 * Crea un link /i/<token>. Para la entrega, anula el link anterior de esa orden y lo anota en
 * la bitácora. Devuelve el token una sola vez (en la base queda su hash).
 */
informesRoutes.post('/enlaces', async (c) => {
  const db = c.get('db');
  const v = await validarJson(c, enlaceInformeInputSchema);
  if (!v.ok) return v.res;
  const d = v.data;
  const token = randomToken(16);
  const id = nuevoId();
  const expiraAt = new Date(Date.now() + DIAS_INFORME * DIA).toISOString();
  const ahora = new Date().toISOString();

  if (d.tipo === 'entrega') {
    const o = await db.query.ordenes.findFirst({ columns: { id: true, clienteId: true, estado: true }, where: eq(ordenes.id, d.ordenId) });
    if (!o) return c.json({ error: 'datos_invalidos', campos: { ordenId: 'La orden no existe' } }, 400);
    if (o.estado === 'cancelada') return c.json({ error: 'orden_cancelada' }, 409);
    const opciones: OpcionesInformeFila = { vehiculoIds: null, desde: null, hasta: null, precios: d.precios, fotos: d.fotos, km: d.km };
    await db.batch([
      db.update(informes).set({ anulado: true }).where(and(eq(informes.ordenId, o.id), eq(informes.tipo, 'entrega'), eq(informes.anulado, false))),
      db.insert(informes).values({ id, tipo: 'entrega', clienteId: o.clienteId, ordenId: o.id, opciones, tokenHash: await sha256Hex(token), expiraAt, createdAt: ahora }),
      db.insert(ordenEventos).values({
        id: nuevoId(),
        ordenId: o.id,
        tipo: 'informe',
        texto: `Informe de entrega enviado (link válido hasta el ${fechaLarga(expiraAt)})`,
        createdAt: ahora,
      }),
    ]);
  } else {
    const cliente = await db.query.clientes.findFirst({ columns: { id: true }, where: eq(clientes.id, d.clienteId) });
    if (!cliente) return c.json({ error: 'datos_invalidos', campos: { clienteId: 'El cliente no existe' } }, 400);
    const opciones: OpcionesInformeFila = { vehiculoIds: d.vehiculoIds, desde: d.desde, hasta: d.hasta, precios: d.precios, fotos: d.fotos, km: d.km };
    if ((await ordenesDelPedido(db, { clienteId: d.clienteId, ordenId: null, opciones })).length === 0) {
      return c.json({ error: 'informe_vacio' }, 409);
    }
    await db.insert(informes).values({ id, tipo: 'historial', clienteId: d.clienteId, ordenId: null, opciones, tokenHash: await sha256Hex(token), expiraAt, createdAt: ahora });
  }
  const body: EnlaceInforme = { id, token, expiraAt };
  return c.json(body, 201);
});

// ---- Link público: /api/i/:token (sin sesión) ----

/**
 * Mismas reglas que el presupuesto: token de 128 bits comparado por hash, vencimiento (410),
 * anulación (404) y rate limit por IP. Las fotos se sirven solo si pertenecen al informe.
 */
export const informePublicoRoutes = new Hono<AppEnv>();

const LIMITES = { ver: 60, csv: 20, foto: 600 } as const;

async function resolver(c: Context<AppEnv>, accion: keyof typeof LIMITES): Promise<InformeFila | Response> {
  const db = c.get('db');
  if (!(await dentroDelLimite(db, `i:${accion}:${ipCliente(c)}`, LIMITES[accion], DIEZ_MIN))) {
    return c.json({ error: 'demasiadas_solicitudes' }, 429, { 'Retry-After': '600' });
  }
  const token = c.req.param('token') ?? '';
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return c.json({ error: 'enlace_invalido' }, 404);
  const inf = await db.query.informes.findFirst({ where: eq(informes.tokenHash, await sha256Hex(token)) });
  if (!inf || inf.anulado) return c.json({ error: 'enlace_invalido' }, 404);
  if (Date.parse(inf.expiraAt) <= Date.now()) return c.json({ error: 'enlace_vencido' }, 410);
  return inf;
}

const pedidoDe = (inf: InformeFila): Pedido => ({ clienteId: inf.clienteId, ordenId: inf.ordenId, opciones: inf.opciones });

informePublicoRoutes.get('/:token', async (c) => {
  const inf = await resolver(c, 'ver');
  if (inf instanceof Response) return inf;
  const informe = await armarInforme(c.get('db'), inf.tipo, pedidoDe(inf), true, inf.expiraAt);
  return informe ? c.json(informe) : c.json({ error: 'enlace_invalido' }, 404);
});

informePublicoRoutes.get('/:token/csv', async (c) => {
  const inf = await resolver(c, 'csv');
  if (inf instanceof Response) return inf;
  const informe = await armarInforme(c.get('db'), inf.tipo, pedidoDe(inf), true, inf.expiraAt);
  if (!informe) return c.json({ error: 'enlace_invalido' }, 404);
  return c.body(informeCsv(informe), 200, cabecerasCsv(nombreCsv(informe)));
});

informePublicoRoutes.get('/:token/fotos/:fotoId', async (c) => {
  const inf = await resolver(c, 'foto');
  if (inf instanceof Response) return inf;
  if (!inf.opciones.fotos) return noEncontrado(c);
  const db = c.get('db');
  const foto = await db.query.fotos.findFirst({ where: eq(fotos.id, c.req.param('fotoId')) });
  if (!foto || (foto.tipo !== 'antes' && foto.tipo !== 'despues')) return noEncontrado(c);
  // La foto debe ser de una orden que el informe muestra (mismos filtros).
  const orden = await db.query.ordenes.findFirst({
    columns: { id: true, clienteId: true, vehiculoId: true, estado: true, ingresoAt: true },
    where: eq(ordenes.id, foto.ordenId),
  });
  if (!orden || !ordenIncluida(orden, pedidoDe(inf))) return noEncontrado(c);
  const objeto = await c.env.FOTOS.get(c.req.query('min') ? foto.r2KeyMiniatura : foto.r2Key);
  if (!objeto) return noEncontrado(c);
  return c.body(objeto.body, 200, {
    'Content-Type': objeto.httpMetadata?.contentType ?? foto.contentType,
    'Cache-Control': 'private, max-age=3600',
    'Content-Disposition': 'inline',
  });
});
