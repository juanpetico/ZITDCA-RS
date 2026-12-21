import { z } from 'zod';
import { textoOpcional } from './clientes';
import { estadoOrdenSchema } from './ordenes';

export const TIPOS_MOVIMIENTO = ['ingreso', 'gasto'] as const;
export const tipoMovimientoSchema = z.enum(TIPOS_MOVIMIENTO);
export type TipoMovimiento = z.infer<typeof tipoMovimientoSchema>;

export const CATEGORIAS_MOVIMIENTO = ['pago_ot', 'abono', 'repuesto_ot', 'repuesto_stock', 'otro'] as const;
export const categoriaMovimientoSchema = z.enum(CATEGORIAS_MOVIMIENTO);
export type CategoriaMovimiento = z.infer<typeof categoriaMovimientoSchema>;

export const MEDIOS_PAGO = ['efectivo', 'transferencia', 'debito', 'credito'] as const;
export const medioPagoSchema = z.enum(MEDIOS_PAGO);
export type MedioPago = z.infer<typeof medioPagoSchema>;

export const NOMBRE_CATEGORIA: Record<CategoriaMovimiento, string> = {
  pago_ot: 'Pago de orden',
  abono: 'Abono a orden',
  repuesto_ot: 'Repuesto para orden',
  repuesto_stock: 'Repuesto para stock',
  otro: 'Otro',
};

export const NOMBRE_MEDIO_PAGO: Record<MedioPago, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  debito: 'Débito',
  credito: 'Crédito',
};

/** Categorías válidas para cada tipo de movimiento. */
export const CATEGORIAS_POR_TIPO: Record<TipoMovimiento, readonly CategoriaMovimiento[]> = {
  ingreso: ['pago_ot', 'abono', 'otro'],
  gasto: ['repuesto_ot', 'repuesto_stock', 'otro'],
};

/** Categorías que van cargadas a una orden. */
export const CATEGORIAS_CON_ORDEN: readonly CategoriaMovimiento[] = ['pago_ot', 'abono', 'repuesto_ot'];

const ZONA = 'America/Santiago';

/** Fecha en Chile (YYYY-MM-DD) de un instante: lo que se guarda en `dia`. */
export function diaChile(fecha: Date | string = new Date()): string {
  // en-CA da el formato ISO (2026-12-21).
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    typeof fecha === 'string' ? new Date(fecha) : fecha,
  );
}

export const diaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha no válida');

const montoSchema = z.preprocess(
  (v) => (typeof v === 'string' ? Number(v.replace(/[.\s$]/g, '')) : v),
  z.number({ message: 'Monto no válido' }).int('Monto en pesos, sin decimales').positive('El monto debe ser mayor que 0').max(100_000_000, 'Monto demasiado alto'),
);

const montoCeroSchema = z.preprocess(
  (v) => (typeof v === 'string' ? Number(v.replace(/[.\s$]/g, '') || '0') : v),
  z.number({ message: 'Monto no válido' }).int('Monto en pesos, sin decimales').min(0, 'Monto no válido').max(100_000_000, 'Monto demasiado alto'),
);

/** Instante ISO; si no viene, es "ahora". No se aceptan fechas futuras (con 5 min de holgura). */
const fechaMovimientoSchema = z
  .string()
  .nullish()
  .transform((v, ctx) => {
    if (!v) return new Date().toISOString();
    const t = Date.parse(v);
    if (Number.isNaN(t)) {
      ctx.addIssue({ code: 'custom', message: 'Fecha no válida' });
      return z.NEVER;
    }
    if (t > Date.now() + 5 * 60 * 1000) {
      ctx.addIssue({ code: 'custom', message: 'La fecha no puede ser futura' });
      return z.NEVER;
    }
    return new Date(t).toISOString();
  });

export const movimientoInputSchema = z
  .object({
    tipo: tipoMovimientoSchema,
    categoria: categoriaMovimientoSchema,
    monto: montoSchema,
    medio: medioPagoSchema,
    ordenId: z.string().min(1).nullish().transform((v) => v ?? null),
    concepto: textoOpcional(200),
    fecha: fechaMovimientoSchema,
  })
  .superRefine((m, ctx) => {
    if (!CATEGORIAS_POR_TIPO[m.tipo].includes(m.categoria)) {
      ctx.addIssue({ code: 'custom', path: ['categoria'], message: 'Categoría no válida para este tipo' });
    }
    const conOrden = CATEGORIAS_CON_ORDEN.includes(m.categoria);
    if (conOrden && !m.ordenId) ctx.addIssue({ code: 'custom', path: ['ordenId'], message: 'Elige la orden' });
    if (!conOrden && m.ordenId) ctx.addIssue({ code: 'custom', path: ['ordenId'], message: 'Esta categoría no va cargada a una orden' });
    if (m.categoria === 'otro' && !m.concepto) ctx.addIssue({ code: 'custom', path: ['concepto'], message: 'Escribe el concepto' });
  });
export type MovimientoInput = z.input<typeof movimientoInputSchema>;

export const anulacionSchema = z.object({
  motivo: z.string().trim().min(3, 'Escribe el motivo').max(500, 'Máximo 500 caracteres'),
});
export type Anulacion = z.input<typeof anulacionSchema>;

export const cierreInputSchema = z.object({
  dia: diaSchema,
  fondoInicial: montoCeroSchema,
  efectivoContado: montoCeroSchema,
  nota: textoOpcional(500),
});
export type CierreInput = z.input<typeof cierreInputSchema>;

// ---- Respuestas ----

const ordenMinima = z.object({
  id: z.string(),
  numero: z.number(),
  patente: z.string(),
  cliente: z.string(),
});

export const movimientoSchema = z.object({
  id: z.string(),
  fecha: z.string(),
  dia: z.string(),
  tipo: tipoMovimientoSchema,
  categoria: categoriaMovimientoSchema,
  monto: z.number(),
  medio: medioPagoSchema,
  ordenId: z.string().nullable(),
  orden: ordenMinima.nullable(),
  concepto: z.string().nullable(),
  anulado: z.boolean(),
  motivoAnulacion: z.string().nullable(),
  anuladoAt: z.string().nullable(),
  createdAt: z.string(),
  /** El día del movimiento tiene un cierre vigente: no se puede anular. */
  diaCerrado: z.boolean(),
});
export type Movimiento = z.infer<typeof movimientoSchema>;

export const resumenCajaSchema = z.object({
  ingresos: z.number(),
  gastos: z.number(),
  neto: z.number(),
  /** Ingresos menos gastos por medio de pago (solo movimientos vigentes). */
  porMedio: z.record(medioPagoSchema, z.object({ ingresos: z.number(), gastos: z.number() })),
  cantidad: z.number(),
  anulados: z.number(),
});
export type ResumenCaja = z.infer<typeof resumenCajaSchema>;

export const movimientosResponseSchema = z.object({
  movimientos: z.array(movimientoSchema),
  resumen: resumenCajaSchema,
  /** true si hay más movimientos de los que se devolvieron (el CSV trae todos). */
  truncado: z.boolean(),
});
export type MovimientosResponse = z.infer<typeof movimientosResponseSchema>;

export const cierreSchema = z.object({
  id: z.string(),
  dia: z.string(),
  fondoInicial: z.number(),
  ingresosEfectivo: z.number(),
  gastosEfectivo: z.number(),
  efectivoEsperado: z.number(),
  efectivoContado: z.number(),
  diferencia: z.number(),
  nota: z.string().nullable(),
  anulado: z.boolean(),
  motivoAnulacion: z.string().nullable(),
  anuladoAt: z.string().nullable(),
  createdAt: z.string(),
});
export type Cierre = z.infer<typeof cierreSchema>;

/** Estado de la caja de un día: movimientos, totales, el cierre vigente y lo necesario para cerrar. */
export const diaCajaSchema = z.object({
  dia: z.string(),
  movimientos: z.array(movimientoSchema),
  resumen: resumenCajaSchema,
  cierre: cierreSchema.nullable(),
  cierresAnulados: z.array(cierreSchema),
  /** Sugerencia de fondo inicial: lo contado en el último cierre anterior. */
  fondoSugerido: z.number(),
});
export type DiaCaja = z.infer<typeof diaCajaSchema>;

/** Pagos de una orden: total de ítems, lo pagado (ingresos vigentes) y el saldo. */
export const cuentaOrdenSchema = z.object({
  total: z.number(),
  pagado: z.number(),
  saldo: z.number(),
  gastos: z.number(),
  movimientos: z.array(movimientoSchema),
});
export type CuentaOrden = z.infer<typeof cuentaOrdenSchema>;

export const porCobrarSchema = z.object({
  id: z.string(),
  numero: z.number(),
  estado: estadoOrdenSchema,
  patente: z.string(),
  vehiculo: z.string(),
  cliente: z.string(),
  telefono: z.string().nullable(),
  total: z.number(),
  pagado: z.number(),
  saldo: z.number(),
  ingresoAt: z.string(),
  entregadoAt: z.string().nullable(),
});
export type PorCobrar = z.infer<typeof porCobrarSchema>;
export const porCobrarResponseSchema = z.object({ ordenes: z.array(porCobrarSchema), total: z.number() });
