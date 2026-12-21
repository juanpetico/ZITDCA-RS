import { relations, sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

// Convenciones (PLAN-ADMIN.md §4): IDs tipo ULID en texto, fechas ISO 8601 UTC en texto,
// montos en pesos enteros. Nada de caja ni de órdenes se borra físicamente.

const ahora = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

/** Cuenta única compartida por los dueños. Debe existir como máximo un registro. */
export const usuario = sqliteTable('usuario', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  salt: text('salt').notNull(),
  iteraciones: integer('iteraciones').notNull(),
  createdAt: text('created_at').notNull().default(ahora),
  updatedAt: text('updated_at').notNull().default(ahora),
});

/** Sesiones activas. Solo se guarda el hash del token de la cookie, nunca el token. */
export const sesiones = sqliteTable('sesiones', {
  id: text('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull().default(ahora),
  lastSeenAt: text('last_seen_at').notNull().default(ahora),
  userAgent: text('user_agent'),
  /** 1 = "Mantener sesión en este dispositivo" (30 días); 0 = sesión corta (12 h, cookie de navegador). */
  persistente: integer('persistente', { mode: 'boolean' }).notNull().default(true),
});

/** Intentos fallidos de inicio de sesión por IP (5 fallos → bloqueo de 15 minutos). */
export const intentosLogin = sqliteTable('intentos_login', {
  ip: text('ip').primaryKey(),
  fallos: integer('fallos').notNull().default(0),
  bloqueadoHasta: text('bloqueado_hasta'),
  updatedAt: text('updated_at').notNull().default(ahora),
});

/** Registro de intentos de inicio de sesión (exitosos y fallidos) para Ajustes → Seguridad. */
export const iniciosSesion = sqliteTable(
  'inicios_sesion',
  {
    id: text('id').primaryKey(),
    exito: integer('exito', { mode: 'boolean' }).notNull(),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: text('created_at').notNull().default(ahora),
  },
  (t) => [index('inicios_sesion_created_at_idx').on(t.createdAt)],
);

// ── Clientes y vehículos (Fase 2) ────────────────────────────────────────────

/** Personas o empresas. Teléfono en formato wa.me (`56912345678`), RUT sin puntos ni guion. */
export const clientes = sqliteTable(
  'clientes',
  {
    id: text('id').primaryKey(),
    tipo: text('tipo', { enum: ['persona', 'empresa'] }).notNull(),
    nombre: text('nombre').notNull(),
    /** Nombre en minúsculas y sin tildes, para buscar sin importar cómo se escriba. */
    nombreBusqueda: text('nombre_busqueda').notNull(),
    rut: text('rut'),
    telefono: text('telefono').notNull(),
    email: text('email'),
    contactoNombre: text('contacto_nombre'),
    notas: text('notas'),
    createdAt: text('created_at').notNull().default(ahora),
    updatedAt: text('updated_at').notNull().default(ahora),
  },
  (t) => [index('clientes_nombre_busqueda_idx').on(t.nombreBusqueda), index('clientes_telefono_idx').on(t.telefono)],
);

/** Vehículos. Sin VIN. La patente es única y se guarda normalizada (`RTPX18`). */
export const vehiculos = sqliteTable(
  'vehiculos',
  {
    id: text('id').primaryKey(),
    clienteId: text('cliente_id')
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    patente: text('patente').notNull().unique(),
    marca: text('marca').notNull(),
    modelo: text('modelo').notNull(),
    anio: integer('anio'),
    notas: text('notas'),
    createdAt: text('created_at').notNull().default(ahora),
    updatedAt: text('updated_at').notNull().default(ahora),
  },
  (t) => [index('vehiculos_cliente_idx').on(t.clienteId)],
);

export const ESTADOS_ORDEN = ['recibido', 'presupuesto', 'en_reparacion', 'listo', 'entregado', 'cancelada'] as const;
/** Igual que `TIPOS_TRABAJO` en @zitdcars/shared. */
export const TIPOS_TRABAJO = ['mantencion', 'frenos', 'suspension', 'motor', 'transmision', 'electrico', 'aire', 'diagnostico'] as const;

/**
 * Órdenes de trabajo. `numero` es correlativo (se muestra como OT-0001). `cliente_id` es el
 * dueño al momento de recibir el auto: si después se traspasa, la orden sigue siendo suya.
 * No se borran: se cancelan.
 */
export const ordenes = sqliteTable(
  'ordenes',
  {
    id: text('id').primaryKey(),
    numero: integer('numero').notNull(),
    vehiculoId: text('vehiculo_id')
      .notNull()
      .references(() => vehiculos.id, { onDelete: 'restrict' }),
    clienteId: text('cliente_id')
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    estado: text('estado', { enum: ESTADOS_ORDEN }).notNull().default('recibido'),
    /** Etiqueta "Falta repuesto": no es un estado, convive con cualquiera. */
    faltaRepuesto: integer('falta_repuesto', { mode: 'boolean' }).notNull().default(false),
    km: integer('km'),
    /** Nivel de combustible en cuartos: 0 (reserva) a 4 (lleno). */
    combustible: integer('combustible'),
    motivoCliente: text('motivo_cliente').notNull(),
    /** JSON con los tipos de trabajo (`TIPOS_TRABAJO`): sirve para contar qué llega más. */
    tiposTrabajo: text('tipos_trabajo', { mode: 'json' }).$type<(typeof TIPOS_TRABAJO)[number][]>().notNull().default(sql`'[]'`),
    /** JSON `{ danos: string[], nota: string | null }` con el estado al recibir. */
    estadoRecepcion: text('estado_recepcion', { mode: 'json' }).$type<{ danos: string[]; nota: string | null }>().notNull(),
    elevador: integer('elevador'),
    ingresoAt: text('ingreso_at').notNull().default(ahora),
    entregaEstimadaAt: text('entrega_estimada_at'),
    entregadoAt: text('entregado_at'),
    notasInternas: text('notas_internas'),
    /** Recomendación para la próxima visita; sale en el informe de entrega. */
    proximaRevision: text('proxima_revision'),
    createdAt: text('created_at').notNull().default(ahora),
    updatedAt: text('updated_at').notNull().default(ahora),
  },
  (t) => [
    uniqueIndex('ordenes_numero_idx').on(t.numero),
    index('ordenes_estado_idx').on(t.estado),
    index('ordenes_vehiculo_idx').on(t.vehiculoId),
    index('ordenes_cliente_idx').on(t.clienteId),
  ],
);

/** Ítems de la orden: mano de obra o repuestos. Montos en pesos. */
export const ordenItems = sqliteTable(
  'orden_items',
  {
    id: text('id').primaryKey(),
    ordenId: text('orden_id')
      .notNull()
      .references(() => ordenes.id, { onDelete: 'cascade' }),
    tipo: text('tipo', { enum: ['mano_obra', 'repuesto', 'mixto'] }).notNull(),
    descripcion: text('descripcion').notNull(),
    cantidad: real('cantidad').notNull(),
    precioUnitario: integer('precio_unitario').notNull(),
    createdAt: text('created_at').notNull().default(ahora),
  },
  (t) => [index('orden_items_orden_idx').on(t.ordenId)],
);

/** Bitácora de la orden: cambios automáticos (estado, ítems, fotos…) y notas escritas a mano. */
export const ordenEventos = sqliteTable(
  'orden_eventos',
  {
    id: text('id').primaryKey(),
    ordenId: text('orden_id')
      .notNull()
      .references(() => ordenes.id, { onDelete: 'cascade' }),
    tipo: text('tipo', {
      enum: ['creada', 'estado', 'falta_repuesto', 'elevador', 'item', 'foto', 'nota', 'datos', 'presupuesto', 'pago', 'informe'],
    }).notNull(),
    texto: text('texto').notNull(),
    createdAt: text('created_at').notNull().default(ahora),
  },
  (t) => [index('orden_eventos_orden_idx').on(t.ordenId, t.createdAt)],
);

/** Fotos en R2 (bucket privado). Se guarda la imagen comprimida y su miniatura. */
export const fotos = sqliteTable(
  'fotos',
  {
    id: text('id').primaryKey(),
    ordenId: text('orden_id')
      .notNull()
      .references(() => ordenes.id, { onDelete: 'cascade' }),
    tipo: text('tipo', { enum: ['recepcion', 'antes', 'despues', 'respaldo'] }).notNull(),
    r2Key: text('r2_key').notNull(),
    r2KeyMiniatura: text('r2_key_miniatura').notNull(),
    contentType: text('content_type').notNull(),
    bytes: integer('bytes').notNull(),
    createdAt: text('created_at').notNull().default(ahora),
  },
  (t) => [index('fotos_orden_idx').on(t.ordenId)],
);

export const ESTADOS_PRESUPUESTO = ['borrador', 'enviado', 'aprobado', 'aprobado_parcial', 'rechazado'] as const;

/**
 * Presupuestos (P-0001). Desde una orden o sueltos (solo cliente y, opcionalmente, vehículo).
 * El total se calcula de los ítems. Del link público solo se guarda el hash del token.
 */
export const presupuestos = sqliteTable(
  'presupuestos',
  {
    id: text('id').primaryKey(),
    numero: integer('numero').notNull(),
    clienteId: text('cliente_id')
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    vehiculoId: text('vehiculo_id').references(() => vehiculos.id, { onDelete: 'restrict' }),
    ordenId: text('orden_id').references(() => ordenes.id, { onDelete: 'restrict' }),
    estado: text('estado', { enum: ESTADOS_PRESUPUESTO }).notNull().default('borrador'),
    /** Texto que ve el cliente: condiciones, validez, garantía. */
    notas: text('notas'),
    tokenHash: text('token_hash'),
    tokenExpiraAt: text('token_expira_at'),
    enviadoAt: text('enviado_at'),
    decididoAt: text('decidido_at'),
    createdAt: text('created_at').notNull().default(ahora),
    updatedAt: text('updated_at').notNull().default(ahora),
  },
  (t) => [
    uniqueIndex('presupuestos_numero_idx').on(t.numero),
    uniqueIndex('presupuestos_token_idx').on(t.tokenHash),
    index('presupuestos_orden_idx').on(t.ordenId),
    index('presupuestos_cliente_idx').on(t.clienteId),
    index('presupuestos_estado_idx').on(t.estado),
  ],
);

/** Ítems del presupuesto. `aprobado` queda en null hasta que el cliente decide. */
export const presupuestoItems = sqliteTable(
  'presupuesto_items',
  {
    id: text('id').primaryKey(),
    presupuestoId: text('presupuesto_id')
      .notNull()
      .references(() => presupuestos.id, { onDelete: 'cascade' }),
    tipo: text('tipo', { enum: ['mano_obra', 'repuesto', 'mixto'] }).notNull(),
    descripcion: text('descripcion').notNull(),
    cantidad: real('cantidad').notNull(),
    precioUnitario: integer('precio_unitario').notNull(),
    aprobado: integer('aprobado', { mode: 'boolean' }),
    createdAt: text('created_at').notNull().default(ahora),
  },
  (t) => [index('presupuesto_items_presupuesto_idx').on(t.presupuestoId)],
);

/** Decisión del cliente: por el link o registrada a mano (con respaldo opcional en R2). */
export const aprobaciones = sqliteTable(
  'aprobaciones',
  {
    id: text('id').primaryKey(),
    presupuestoId: text('presupuesto_id')
      .notNull()
      .references(() => presupuestos.id, { onDelete: 'cascade' }),
    decision: text('decision', { enum: ['aprobado', 'aprobado_parcial', 'rechazado'] }).notNull(),
    medio: text('medio', { enum: ['link', 'presencial', 'llamada', 'whatsapp'] }).notNull(),
    fecha: text('fecha').notNull(),
    nota: text('nota'),
    respaldoR2Key: text('respaldo_r2_key'),
    /** Navegador del cliente cuando responde por el link (respaldo de quién aprobó). */
    userAgent: text('user_agent'),
    createdAt: text('created_at').notNull().default(ahora),
  },
  (t) => [index('aprobaciones_presupuesto_idx').on(t.presupuestoId)],
);

export const TIPOS_MOVIMIENTO = ['ingreso', 'gasto'] as const;
export const CATEGORIAS_MOVIMIENTO = ['pago_ot', 'abono', 'repuesto_ot', 'repuesto_stock', 'otro'] as const;
export const MEDIOS_PAGO = ['efectivo', 'transferencia', 'debito', 'credito'] as const;

/**
 * Caja: ingresos (pago o abono a una orden, u otro) y gastos (repuesto para una orden, para
 * stock, u otro). `fecha` es el instante en UTC; `dia` es la fecha en Chile (YYYY-MM-DD), para
 * filtrar por día sin calcular husos en SQL. No se borran: se anulan con motivo.
 */
export const movimientosCaja = sqliteTable(
  'movimientos_caja',
  {
    id: text('id').primaryKey(),
    fecha: text('fecha').notNull(),
    dia: text('dia').notNull(),
    tipo: text('tipo', { enum: TIPOS_MOVIMIENTO }).notNull(),
    categoria: text('categoria', { enum: CATEGORIAS_MOVIMIENTO }).notNull(),
    monto: integer('monto').notNull(),
    medio: text('medio', { enum: MEDIOS_PAGO }).notNull(),
    ordenId: text('orden_id').references(() => ordenes.id, { onDelete: 'restrict' }),
    concepto: text('concepto'),
    anulado: integer('anulado', { mode: 'boolean' }).notNull().default(false),
    motivoAnulacion: text('motivo_anulacion'),
    anuladoAt: text('anulado_at'),
    createdAt: text('created_at').notNull().default(ahora),
  },
  (t) => [index('movimientos_caja_dia_idx').on(t.dia), index('movimientos_caja_orden_idx').on(t.ordenId)],
);

/**
 * Cierre de caja diario: efectivo esperado (fondo inicial + ingresos − gastos en efectivo del
 * día) contra el contado. Un día cerrado no admite movimientos nuevos ni anulaciones; para
 * corregir, se anula el cierre (con motivo) y se vuelve a cerrar.
 */
export const cierresCaja = sqliteTable(
  'cierres_caja',
  {
    id: text('id').primaryKey(),
    dia: text('dia').notNull(),
    fondoInicial: integer('fondo_inicial').notNull(),
    ingresosEfectivo: integer('ingresos_efectivo').notNull(),
    gastosEfectivo: integer('gastos_efectivo').notNull(),
    efectivoEsperado: integer('efectivo_esperado').notNull(),
    efectivoContado: integer('efectivo_contado').notNull(),
    diferencia: integer('diferencia').notNull(),
    nota: text('nota'),
    anulado: integer('anulado', { mode: 'boolean' }).notNull().default(false),
    motivoAnulacion: text('motivo_anulacion'),
    anuladoAt: text('anulado_at'),
    createdAt: text('created_at').notNull().default(ahora),
  },
  (t) => [
    // Un solo cierre vigente por día; los anulados quedan como historial.
    uniqueIndex('cierres_caja_dia_vigente_idx').on(t.dia).where(sql`${t.anulado} = 0`),
    index('cierres_caja_dia_idx').on(t.dia),
  ],
);

/** Opciones guardadas con cada link de informe (qué se comparte). */
export type OpcionesInformeFila = {
  vehiculoIds: string[] | null;
  desde: string | null;
  hasta: string | null;
  precios: boolean;
  fotos: boolean;
  km: boolean;
};

/**
 * Links públicos de informes (/i/<token>): el historial de un cliente o el informe de entrega
 * de una orden. Mismo esquema que el presupuesto: solo el hash del token, vencimiento y
 * anulación. Los datos se leen al abrir el link (no es una copia congelada).
 */
export const informes = sqliteTable(
  'informes',
  {
    id: text('id').primaryKey(),
    tipo: text('tipo', { enum: ['historial', 'entrega'] }).notNull(),
    clienteId: text('cliente_id')
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    ordenId: text('orden_id').references(() => ordenes.id, { onDelete: 'restrict' }),
    opciones: text('opciones', { mode: 'json' }).$type<OpcionesInformeFila>().notNull(),
    tokenHash: text('token_hash').notNull(),
    expiraAt: text('expira_at').notNull(),
    anulado: integer('anulado', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull().default(ahora),
  },
  (t) => [uniqueIndex('informes_token_idx').on(t.tokenHash), index('informes_orden_idx').on(t.ordenId), index('informes_cliente_idx').on(t.clienteId)],
);

/** Rate limit de ventana fija para rutas públicas (clave = ruta + IP). */
export const limitesUso = sqliteTable('limites_uso', {
  clave: text('clave').primaryKey(),
  conteo: integer('conteo').notNull(),
  ventanaInicio: text('ventana_inicio').notNull(),
});

export const clientesRelaciones = relations(clientes, ({ many }) => ({ vehiculos: many(vehiculos), ordenes: many(ordenes), presupuestos: many(presupuestos) }));
export const vehiculosRelaciones = relations(vehiculos, ({ one, many }) => ({
  cliente: one(clientes, { fields: [vehiculos.clienteId], references: [clientes.id] }),
  ordenes: many(ordenes),
}));
export const ordenesRelaciones = relations(ordenes, ({ one, many }) => ({
  vehiculo: one(vehiculos, { fields: [ordenes.vehiculoId], references: [vehiculos.id] }),
  cliente: one(clientes, { fields: [ordenes.clienteId], references: [clientes.id] }),
  items: many(ordenItems),
  eventos: many(ordenEventos),
  fotos: many(fotos),
  presupuestos: many(presupuestos),
  movimientos: many(movimientosCaja),
}));
export const presupuestosRelaciones = relations(presupuestos, ({ one, many }) => ({
  cliente: one(clientes, { fields: [presupuestos.clienteId], references: [clientes.id] }),
  vehiculo: one(vehiculos, { fields: [presupuestos.vehiculoId], references: [vehiculos.id] }),
  orden: one(ordenes, { fields: [presupuestos.ordenId], references: [ordenes.id] }),
  items: many(presupuestoItems),
  aprobaciones: many(aprobaciones),
}));
export const presupuestoItemsRelaciones = relations(presupuestoItems, ({ one }) => ({
  presupuesto: one(presupuestos, { fields: [presupuestoItems.presupuestoId], references: [presupuestos.id] }),
}));
export const aprobacionesRelaciones = relations(aprobaciones, ({ one }) => ({
  presupuesto: one(presupuestos, { fields: [aprobaciones.presupuestoId], references: [presupuestos.id] }),
}));
export const ordenItemsRelaciones = relations(ordenItems, ({ one }) => ({
  orden: one(ordenes, { fields: [ordenItems.ordenId], references: [ordenes.id] }),
}));
export const ordenEventosRelaciones = relations(ordenEventos, ({ one }) => ({
  orden: one(ordenes, { fields: [ordenEventos.ordenId], references: [ordenes.id] }),
}));
export const movimientosCajaRelaciones = relations(movimientosCaja, ({ one }) => ({
  orden: one(ordenes, { fields: [movimientosCaja.ordenId], references: [ordenes.id] }),
}));
export const fotosRelaciones = relations(fotos, ({ one }) => ({
  orden: one(ordenes, { fields: [fotos.ordenId], references: [ordenes.id] }),
}));

export type Usuario = typeof usuario.$inferSelect;
export type Sesion = typeof sesiones.$inferSelect;
export type IntentoLogin = typeof intentosLogin.$inferSelect;
export type InicioSesion = typeof iniciosSesion.$inferSelect;
export type ClienteFila = typeof clientes.$inferSelect;
export type VehiculoFila = typeof vehiculos.$inferSelect;
export type OrdenFila = typeof ordenes.$inferSelect;
export type OrdenItemFila = typeof ordenItems.$inferSelect;
export type OrdenEventoFila = typeof ordenEventos.$inferSelect;
export type FotoFila = typeof fotos.$inferSelect;
export type PresupuestoFila = typeof presupuestos.$inferSelect;
export type PresupuestoItemFila = typeof presupuestoItems.$inferSelect;
export type AprobacionFila = typeof aprobaciones.$inferSelect;
export type MovimientoCajaFila = typeof movimientosCaja.$inferSelect;
export type CierreCajaFila = typeof cierresCaja.$inferSelect;
export type InformeFila = typeof informes.$inferSelect;
