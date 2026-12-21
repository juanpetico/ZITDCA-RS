import { z } from 'zod';
import { diaSchema } from './caja';
import { estadoOrdenSchema, tipoItemSchema } from './ordenes';

/** Días que dura un link de informe. */
export const DIAS_INFORME = 30;

export const tipoInformeSchema = z.enum(['historial', 'entrega']);
export type TipoInforme = z.infer<typeof tipoInformeSchema>;

const booleano = (porDefecto: boolean) =>
  z.preprocess((v) => (v === '0' || v === 'false' ? false : v === '1' || v === 'true' ? true : v), z.boolean()).default(porDefecto);

/** Qué incluye el informe. En la query string: `precios=0`, `fotos=0`, `km=0` para quitar. */
export const opcionesInformeSchema = z.object({
  precios: booleano(true),
  fotos: booleano(true),
  km: booleano(true),
});
export type OpcionesInforme = z.output<typeof opcionesInformeSchema>;

/**
 * Historial de un cliente o empresa: filtros + opciones. `vehiculoIds` vacío o ausente = todos.
 * `desde`/`hasta` son días en Chile (inclusive) sobre la fecha de ingreso de la orden.
 */
export const filtroHistorialSchema = opcionesInformeSchema
  .extend({
    clienteId: z.string().min(1, 'Elige el cliente'),
    vehiculoIds: z
      .preprocess((v) => (typeof v === 'string' ? v.split(',').filter(Boolean) : v), z.array(z.string().min(1)).max(50))
      .optional()
      .transform((v) => (v && v.length ? v : null)),
    desde: diaSchema.nullish().transform((v) => v ?? null),
    hasta: diaSchema.nullish().transform((v) => v ?? null),
  })
  .refine((f) => !f.desde || !f.hasta || f.desde <= f.hasta, { path: ['hasta'], message: 'La fecha final es anterior a la inicial' });
export type FiltroHistorial = z.input<typeof filtroHistorialSchema>;

/** Crear un link: historial (con sus filtros) o entrega de una orden. */
export const enlaceInformeInputSchema = z.discriminatedUnion('tipo', [
  filtroHistorialSchema.safeExtend({ tipo: z.literal('historial') }),
  opcionesInformeSchema.extend({ tipo: z.literal('entrega'), ordenId: z.string().min(1) }),
]);
export type EnlaceInformeInput = z.input<typeof enlaceInformeInputSchema>;

export const enlaceInformeSchema = z.object({ id: z.string(), token: z.string(), expiraAt: z.string() });
export type EnlaceInforme = z.infer<typeof enlaceInformeSchema>;

// ---- El informe (lo mismo para el admin y para el link público) ----

const vehiculoInforme = z.object({
  patente: z.string(),
  marca: z.string(),
  modelo: z.string(),
  anio: z.number().nullable(),
});

export const ordenInformeSchema = z.object({
  numero: z.number(),
  estado: estadoOrdenSchema,
  vehiculo: vehiculoInforme,
  ingresoAt: z.string(),
  entregadoAt: z.string().nullable(),
  km: z.number().nullable(),
  motivoCliente: z.string(),
  items: z.array(
    z.object({
      tipo: tipoItemSchema,
      descripcion: z.string(),
      cantidad: z.number(),
      /** null si el informe va sin precios. */
      precioUnitario: z.number().nullable(),
    }),
  ),
  total: z.number().nullable(),
  fotos: z.array(z.object({ id: z.string(), tipo: z.enum(['antes', 'despues']) })),
  proximaRevision: z.string().nullable(),
});
export type OrdenInforme = z.infer<typeof ordenInformeSchema>;

export const informeSchema = z.object({
  tipo: tipoInformeSchema,
  taller: z.object({ nombre: z.string(), whatsapp: z.string() }),
  /** En el link público, una persona aparece solo con su nombre de pila. */
  cliente: z.object({ nombre: z.string(), tipo: z.enum(['persona', 'empresa']), telefono: z.string().nullable() }),
  vehiculos: z.array(vehiculoInforme),
  desde: z.string().nullable(),
  hasta: z.string().nullable(),
  opciones: z.object({ precios: z.boolean(), fotos: z.boolean(), km: z.boolean() }),
  ordenes: z.array(ordenInformeSchema),
  total: z.number().nullable(),
  generadoAt: z.string(),
  expiraAt: z.string().nullable(),
});
export type Informe = z.infer<typeof informeSchema>;
