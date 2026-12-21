import { z } from 'zod';
import { clienteSchema, textoOpcional, vehiculoSchema } from './clientes';

export const ESTADOS_ORDEN = ['recibido', 'presupuesto', 'en_reparacion', 'listo', 'entregado', 'cancelada'] as const;
export const estadoOrdenSchema = z.enum(ESTADOS_ORDEN);
export type EstadoOrden = z.infer<typeof estadoOrdenSchema>;

/** Estados en que el auto sigue en el taller. */
export const ESTADOS_ACTIVOS: readonly EstadoOrden[] = ['recibido', 'presupuesto', 'en_reparacion', 'listo'];

export const NOMBRE_ESTADO: Record<EstadoOrden, string> = {
  recibido: 'Recibido',
  presupuesto: 'Presupuesto',
  en_reparacion: 'En reparación',
  listo: 'Listo',
  entregado: 'Entregado',
  cancelada: 'Cancelada',
};

/**
 * Lo que el auto ya traía al recibirlo, por zona. Pocas opciones a propósito: la nota y las
 * fotos de recepción dan el detalle. Las órdenes antiguas pueden traer otras etiquetas.
 */
export const DANOS_RECEPCION = [
  'Carrocería (rayones, abolladuras)',
  'Parachoques',
  'Vidrios, espejos u ópticos',
  'Interior',
  'Testigos encendidos',
  'Otro',
] as const;

/** Tipo de trabajo que pide el cliente: permite contar qué llega más al taller. */
export const TIPOS_TRABAJO = [
  'mantencion',
  'frenos',
  'suspension',
  'motor',
  'transmision',
  'electrico',
  'aire',
  'diagnostico',
] as const;
export const tipoTrabajoSchema = z.enum(TIPOS_TRABAJO);
export type TipoTrabajo = z.infer<typeof tipoTrabajoSchema>;
export const NOMBRE_TIPO_TRABAJO: Record<TipoTrabajo, string> = {
  mantencion: 'Mantención',
  frenos: 'Frenos',
  suspension: 'Suspensión y dirección',
  motor: 'Motor',
  transmision: 'Embrague y transmisión',
  electrico: 'Eléctrico y batería',
  aire: 'Aire acondicionado',
  diagnostico: 'Diagnóstico u otro',
};
const tiposTrabajoSchema = z.array(tipoTrabajoSchema).max(TIPOS_TRABAJO.length).transform((t) => [...new Set(t)]);

export const NIVELES_COMBUSTIBLE = ['Reserva', '1/4', '1/2', '3/4', 'Lleno'] as const;

/** `OT-0007` */
export const formatearNumeroOrden = (n: number) => `OT-${String(n).padStart(4, '0')}`;

/** Entero opcional que acepta "123.456" o 123456. */
const enteroOpcional = (mensaje: string, min: number, max: number) =>
  z
    .union([z.number(), z.string(), z.null()])
    .optional()
    .transform((v, ctx) => {
      if (v === null || v === undefined) return null;
      const texto = typeof v === 'number' ? String(v) : v.replace(/[.\s]/g, '');
      if (texto === '') return null;
      const n = Number(texto);
      if (!Number.isInteger(n) || n < min || n > max) {
        ctx.addIssue({ code: 'custom', message: mensaje });
        return z.NEVER;
      }
      return n;
    });

const fechaOpcional = z
  .string()
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Fecha no válida');

export const elevadorSchema = z.union([z.literal(1), z.literal(2), z.null()]);

export const estadoRecepcionSchema = z.object({
  danos: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  nota: textoOpcional(1000),
});
export type EstadoRecepcion = z.output<typeof estadoRecepcionSchema>;

/** Recepción del vehículo: crea la orden. El cliente es el dueño actual del vehículo. */
export const ordenInputSchema = z.object({
  vehiculoId: z.string().min(1, 'Elige el vehículo'),
  km: enteroOpcional('Kilometraje no válido', 0, 3_000_000),
  combustible: z.union([z.number().int().min(0).max(4), z.null()]).optional().transform((v) => v ?? null),
  motivoCliente: z.string().trim().min(3, 'Escribe qué pide el cliente').max(2000, 'Máximo 2000 caracteres'),
  tiposTrabajo: tiposTrabajoSchema.default([]),
  estadoRecepcion: estadoRecepcionSchema.default({ danos: [], nota: null }),
  elevador: elevadorSchema.optional().transform((v) => v ?? null),
  entregaEstimadaAt: fechaOpcional,
});
export type OrdenInput = z.input<typeof ordenInputSchema>;

/** Cambios parciales de una orden; solo se aplican los campos presentes. */
export const ordenCambiosSchema = z
  .object({
    estado: estadoOrdenSchema,
    faltaRepuesto: z.boolean(),
    elevador: elevadorSchema,
    km: enteroOpcional('Kilometraje no válido', 0, 3_000_000),
    combustible: z.union([z.number().int().min(0).max(4), z.null()]),
    motivoCliente: z.string().trim().min(3, 'Escribe qué pide el cliente').max(2000, 'Máximo 2000 caracteres'),
    tiposTrabajo: tiposTrabajoSchema,
    estadoRecepcion: estadoRecepcionSchema,
    entregaEstimadaAt: fechaOpcional,
    notasInternas: textoOpcional(5000),
    proximaRevision: textoOpcional(500),
  })
  .partial();
export type OrdenCambios = z.input<typeof ordenCambiosSchema>;

/** `mixto`: un solo precio que incluye mano de obra y repuesto (p. ej. "Cambio de pastillas, con pastillas"). */
export const tipoItemSchema = z.enum(['mano_obra', 'repuesto', 'mixto']);
export type TipoItem = z.infer<typeof tipoItemSchema>;
export const NOMBRE_TIPO_ITEM: Record<TipoItem, string> = { mano_obra: 'Mano de obra', repuesto: 'Repuesto', mixto: 'Mano de obra y repuesto' };

const numeroFlexible = (v: unknown) => (typeof v === 'string' ? Number(v.replace(/\./g, '').replace(',', '.')) : v);

export const ordenItemInputSchema = z.object({
  tipo: tipoItemSchema,
  descripcion: z.string().trim().min(2, 'Describe el ítem').max(200, 'Máximo 200 caracteres'),
  cantidad: z.preprocess(numeroFlexible, z.number({ message: 'Cantidad no válida' }).positive('Cantidad no válida').max(10_000)),
  precioUnitario: z.preprocess(
    numeroFlexible,
    z.number({ message: 'Precio no válido' }).int('Precio en pesos, sin decimales').min(0, 'Precio no válido').max(100_000_000),
  ),
});
export type OrdenItemInput = z.input<typeof ordenItemInputSchema>;

export const notaInputSchema = z.object({ texto: z.string().trim().min(1, 'Escribe la nota').max(2000) });

export const tipoFotoSchema = z.enum(['recepcion', 'antes', 'despues', 'respaldo']);
export type TipoFoto = z.infer<typeof tipoFotoSchema>;

// ---- Respuestas ----

export const ordenItemSchema = z.object({
  id: z.string(),
  tipo: tipoItemSchema,
  descripcion: z.string(),
  cantidad: z.number(),
  precioUnitario: z.number(),
  createdAt: z.string(),
});
export type OrdenItem = z.infer<typeof ordenItemSchema>;

export const ordenEventoSchema = z.object({
  id: z.string(),
  tipo: z.string(),
  texto: z.string(),
  createdAt: z.string(),
});
export type OrdenEvento = z.infer<typeof ordenEventoSchema>;

export const fotoSchema = z.object({
  id: z.string(),
  tipo: tipoFotoSchema,
  bytes: z.number(),
  createdAt: z.string(),
});
export type Foto = z.infer<typeof fotoSchema>;

export const ordenSchema = z.object({
  id: z.string(),
  numero: z.number(),
  vehiculoId: z.string(),
  clienteId: z.string(),
  estado: estadoOrdenSchema,
  faltaRepuesto: z.boolean(),
  km: z.number().nullable(),
  combustible: z.number().nullable(),
  motivoCliente: z.string(),
  tiposTrabajo: z.array(tipoTrabajoSchema),
  estadoRecepcion: z.object({ danos: z.array(z.string()), nota: z.string().nullable() }),
  elevador: z.number().nullable(),
  ingresoAt: z.string(),
  entregaEstimadaAt: z.string().nullable(),
  entregadoAt: z.string().nullable(),
  notasInternas: z.string().nullable(),
  proximaRevision: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Orden = z.infer<typeof ordenSchema>;

const vehiculoResumen = vehiculoSchema.pick({ id: true, patente: true, marca: true, modelo: true, anio: true });
const clienteResumen = clienteSchema.pick({ id: true, nombre: true, tipo: true, telefono: true });

/** Fila del listado de órdenes. */
export const ordenListadoSchema = ordenSchema
  .pick({
    id: true,
    numero: true,
    estado: true,
    faltaRepuesto: true,
    km: true,
    motivoCliente: true,
    elevador: true,
    ingresoAt: true,
    entregaEstimadaAt: true,
    entregadoAt: true,
  })
  .extend({ vehiculo: vehiculoResumen, cliente: clienteResumen, total: z.number() });
export type OrdenListado = z.infer<typeof ordenListadoSchema>;
export const ordenesResponseSchema = z.object({ ordenes: z.array(ordenListadoSchema) });

export const ordenDetalleSchema = ordenSchema.extend({
  vehiculo: vehiculoResumen,
  cliente: clienteResumen,
  items: z.array(ordenItemSchema),
  eventos: z.array(ordenEventoSchema),
  fotos: z.array(fotoSchema),
  total: z.number(),
});
export type OrdenDetalle = z.infer<typeof ordenDetalleSchema>;

/** Total de los ítems, redondeado a pesos. */
export function totalItems(items: { cantidad: number; precioUnitario: number }[]): number {
  return Math.round(items.reduce((s, i) => s + i.cantidad * i.precioUnitario, 0));
}
