import { relations, sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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

export const clientesRelaciones = relations(clientes, ({ many }) => ({ vehiculos: many(vehiculos) }));
export const vehiculosRelaciones = relations(vehiculos, ({ one }) => ({
  cliente: one(clientes, { fields: [vehiculos.clienteId], references: [clientes.id] }),
}));

export type Usuario = typeof usuario.$inferSelect;
export type Sesion = typeof sesiones.$inferSelect;
export type IntentoLogin = typeof intentosLogin.$inferSelect;
export type InicioSesion = typeof iniciosSesion.$inferSelect;
export type ClienteFila = typeof clientes.$inferSelect;
export type VehiculoFila = typeof vehiculos.$inferSelect;
