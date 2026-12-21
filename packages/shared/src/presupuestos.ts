import { z } from 'zod';
import { clienteSchema, textoOpcional, vehiculoSchema } from './clientes';
import { ordenItemInputSchema, tipoItemSchema } from './ordenes';

/** Datos del taller que ve el cliente. Mantener igual que apps/web/src/data/site.ts. */
export const TALLER = { nombre: "ZIT'DCA RS", whatsapp: '56944563675' } as const;

export const ESTADOS_PRESUPUESTO = ['borrador', 'enviado', 'aprobado', 'aprobado_parcial', 'rechazado'] as const;
export const estadoPresupuestoSchema = z.enum(ESTADOS_PRESUPUESTO);
export type EstadoPresupuesto = z.infer<typeof estadoPresupuestoSchema>;

export const NOMBRE_ESTADO_PRESUPUESTO: Record<EstadoPresupuesto, string> = {
  borrador: 'Borrador',
  enviado: 'Enviado',
  aprobado: 'Aprobado',
  aprobado_parcial: 'Aprobado en parte',
  rechazado: 'Rechazado',
};

/** Estados en que todavía se puede editar y decidir. */
export const PRESUPUESTO_ABIERTO: readonly EstadoPresupuesto[] = ['borrador', 'enviado'];

export const decisionSchema = z.enum(['aprobado', 'aprobado_parcial', 'rechazado']);
export type Decision = z.infer<typeof decisionSchema>;
export const medioSchema = z.enum(['link', 'presencial', 'llamada', 'whatsapp']);
export type Medio = z.infer<typeof medioSchema>;
export const NOMBRE_MEDIO: Record<Medio, string> = {
  link: 'Link',
  presencial: 'En persona',
  llamada: 'Llamada',
  whatsapp: 'WhatsApp',
};

/** Días que dura el link público. */
export const DIAS_LINK = 15;

export const formatearNumeroPresupuesto = (n: number) => `P-${String(n).padStart(4, '0')}`;

/**
 * Crear: desde una orden (toma cliente y vehículo de ella) o suelto (cliente obligatorio).
 * El panel lo arma sin guardar y lo crea de una vez con sus ítems al apretar "Guardar".
 */
export const presupuestoInputSchema = z
  .object({
    ordenId: z.string().min(1).nullish(),
    clienteId: z.string().min(1).nullish(),
    vehiculoId: z.string().min(1).nullish(),
    notas: textoOpcional(2000),
    items: z.array(ordenItemInputSchema).max(200).default([]),
  })
  .refine((p) => p.ordenId || p.clienteId || p.vehiculoId, { message: 'Elige la orden, el vehículo o el cliente', path: ['clienteId'] });
export type PresupuestoInput = z.input<typeof presupuestoInputSchema>;

export const presupuestoCambiosSchema = z.object({ notas: textoOpcional(2000) });

/**
 * Decisión. Si es aprobación parcial, `itemsAprobados` dice cuáles; si es total o rechazo se ignora.
 * Por el link el medio siempre es `link` (lo fija el servidor).
 */
export const decisionClienteSchema = z
  .object({
    decision: decisionSchema,
    itemsAprobados: z.array(z.string()).max(200).default([]),
  })
  .refine((d) => d.decision !== 'aprobado_parcial' || d.itemsAprobados.length > 0, {
    message: 'Elige al menos un ítem',
    path: ['itemsAprobados'],
  });
export type DecisionCliente = z.input<typeof decisionClienteSchema>;

export const decisionManualSchema = z
  .object({
    decision: decisionSchema,
    itemsAprobados: z.array(z.string()).max(200).default([]),
    medio: medioSchema.exclude(['link']),
    fecha: z
      .string()
      .nullish()
      .transform((v) => v || null)
      .refine((v) => v === null || !Number.isNaN(Date.parse(v)), 'Fecha no válida'),
    nota: textoOpcional(1000),
  })
  .refine((d) => d.decision !== 'aprobado_parcial' || d.itemsAprobados.length > 0, {
    message: 'Elige al menos un ítem',
    path: ['itemsAprobados'],
  });
export type DecisionManual = z.input<typeof decisionManualSchema>;

// ---- Respuestas ----

export const presupuestoItemSchema = z.object({
  id: z.string(),
  tipo: tipoItemSchema,
  descripcion: z.string(),
  cantidad: z.number(),
  precioUnitario: z.number(),
  aprobado: z.boolean().nullable(),
  createdAt: z.string(),
});
export type PresupuestoItem = z.infer<typeof presupuestoItemSchema>;

export const aprobacionSchema = z.object({
  id: z.string(),
  decision: decisionSchema,
  medio: medioSchema,
  fecha: z.string(),
  nota: z.string().nullable(),
  tieneRespaldo: z.boolean(),
  createdAt: z.string(),
});
export type Aprobacion = z.infer<typeof aprobacionSchema>;

const vehiculoResumen = vehiculoSchema.pick({ id: true, patente: true, marca: true, modelo: true, anio: true });
const clienteResumen = clienteSchema.pick({ id: true, nombre: true, tipo: true, telefono: true });

export const presupuestoListadoSchema = z.object({
  id: z.string(),
  numero: z.number(),
  estado: estadoPresupuestoSchema,
  ordenId: z.string().nullable(),
  ordenNumero: z.number().nullable(),
  cliente: clienteResumen,
  vehiculo: vehiculoResumen.nullable(),
  total: z.number(),
  /** Suma de los ítems aprobados (0 mientras no hay respuesta). */
  totalAprobado: z.number(),
  items: z.number(),
  enviadoAt: z.string().nullable(),
  decididoAt: z.string().nullable(),
  createdAt: z.string(),
});
export type PresupuestoListado = z.infer<typeof presupuestoListadoSchema>;
export const presupuestosResponseSchema = z.object({ presupuestos: z.array(presupuestoListadoSchema) });

export const presupuestoDetalleSchema = presupuestoListadoSchema.extend({
  notas: z.string().nullable(),
  /** Si hay un link vigente (el token no se puede recuperar: solo se ve al generarlo). */
  linkExpiraAt: z.string().nullable(),
  itemsDetalle: z.array(presupuestoItemSchema),
  aprobaciones: z.array(aprobacionSchema),
  updatedAt: z.string(),
});
export type PresupuestoDetalle = z.infer<typeof presupuestoDetalleSchema>;

export const enlaceResponseSchema = z.object({ token: z.string(), expiraAt: z.string() });

/** Lo que ve el cliente en el link público: sin ids internos ni datos de contacto. */
export const presupuestoPublicoSchema = z.object({
  numero: z.number(),
  estado: estadoPresupuestoSchema,
  clienteNombre: z.string(),
  vehiculo: z.object({ patente: z.string(), marca: z.string(), modelo: z.string(), anio: z.number().nullable() }).nullable(),
  items: z.array(presupuestoItemSchema.pick({ id: true, tipo: true, descripcion: true, cantidad: true, precioUnitario: true, aprobado: true })),
  total: z.number(),
  notas: z.string().nullable(),
  fecha: z.string(),
  expiraAt: z.string(),
  decididoAt: z.string().nullable(),
  taller: z.object({ nombre: z.string(), whatsapp: z.string() }),
});
export type PresupuestoPublico = z.infer<typeof presupuestoPublicoSchema>;
