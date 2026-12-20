import { z } from 'zod';
import { normalizarRut, normalizarTelefono, rutValido } from './formato';
import { normalizarPatente } from './patente';

export const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((v) => (v === '' ? null : v))
    .nullish()
    .transform((v) => v ?? null);

export const tipoClienteSchema = z.enum(['persona', 'empresa']);
export type TipoCliente = z.infer<typeof tipoClienteSchema>;

/** Datos de un cliente al crearlo o editarlo. Normaliza RUT y teléfono. */
export const clienteInputSchema = z
  .object({
    tipo: tipoClienteSchema,
    nombre: z.string().trim().min(2, 'Escribe el nombre').max(120, 'Máximo 120 caracteres'),
    rut: z
      .string()
      .trim()
      .nullish()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || rutValido(v), 'RUT no válido')
      .transform((v) => (v ? normalizarRut(v) : null)),
    telefono: z
      .string()
      .trim()
      .min(1, 'Escribe un teléfono')
      .transform((v, ctx) => {
        const t = normalizarTelefono(v);
        if (!t) {
          ctx.addIssue({ code: 'custom', message: 'Teléfono no válido (ej: 9 1234 5678)' });
          return z.NEVER;
        }
        return t;
      }),
    email: z
      .string()
      .trim()
      .nullish()
      .transform((v) => (v ? v.toLowerCase() : null))
      .refine((v) => v === null || z.email().safeParse(v).success, 'Correo no válido'),
    contactoNombre: textoOpcional(120),
    notas: textoOpcional(2000),
  })
  .transform((c) => ({ ...c, contactoNombre: c.tipo === 'empresa' ? c.contactoNombre : null }));
export type ClienteInput = z.input<typeof clienteInputSchema>;
export type ClienteDatos = z.output<typeof clienteInputSchema>;

const anioActual = () => new Date().getFullYear();

/** Datos de un vehículo. La patente se guarda normalizada (`RTPX18`). */
export const vehiculoInputSchema = z.object({
  clienteId: z.string().min(1, 'Elige el dueño'),
  patente: z
    .string()
    .transform((v) => normalizarPatente(v))
    .refine((v) => /^[A-Z0-9]{5,8}$/.test(v) && /[A-Z]/.test(v) && /\d/.test(v), 'Patente no válida (ej: RTPX18)'),
  marca: z.string().trim().min(1, 'Escribe la marca').max(40, 'Máximo 40 caracteres'),
  modelo: z.string().trim().min(1, 'Escribe el modelo').max(60, 'Máximo 60 caracteres'),
  anio: z
    .union([z.number(), z.string(), z.null()])
    .optional()
    .transform((v, ctx) => {
      if (v === null || v === undefined || v === '') return null;
      const n = typeof v === 'number' ? v : Number(v);
      if (!Number.isInteger(n) || n < 1950 || n > anioActual() + 1) {
        ctx.addIssue({ code: 'custom', message: `Año entre 1950 y ${anioActual() + 1}` });
        return z.NEVER;
      }
      return n;
    }),
  notas: textoOpcional(2000),
});
export type VehiculoInput = z.input<typeof vehiculoInputSchema>;
export type VehiculoDatos = z.output<typeof vehiculoInputSchema>;

// ── Respuestas de la API ─────────────────────────────────────────────────────

export const vehiculoSchema = z.object({
  id: z.string(),
  clienteId: z.string(),
  patente: z.string(),
  marca: z.string(),
  modelo: z.string(),
  anio: z.number().nullable(),
  notas: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Vehiculo = z.infer<typeof vehiculoSchema>;

export const clienteSchema = z.object({
  id: z.string(),
  tipo: tipoClienteSchema,
  nombre: z.string(),
  rut: z.string().nullable(),
  telefono: z.string(),
  email: z.string().nullable(),
  contactoNombre: z.string().nullable(),
  notas: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Cliente = z.infer<typeof clienteSchema>;

/** Fila del listado: el cliente más las patentes de sus vehículos. */
export const clienteListadoSchema = clienteSchema.extend({ patentes: z.array(z.string()) });
export const clientesResponseSchema = z.object({ clientes: z.array(clienteListadoSchema), total: z.number() });
export type ClienteListado = z.infer<typeof clienteListadoSchema>;

export const clienteDetalleSchema = clienteSchema.extend({ vehiculos: z.array(vehiculoSchema) });
export type ClienteDetalle = z.infer<typeof clienteDetalleSchema>;

export const vehiculoDetalleSchema = vehiculoSchema.extend({
  cliente: clienteSchema.pick({ id: true, nombre: true, tipo: true, telefono: true }),
});
export type VehiculoDetalle = z.infer<typeof vehiculoDetalleSchema>;

export const busquedaResponseSchema = z.object({
  clientes: z.array(clienteListadoSchema),
  vehiculos: z.array(vehiculoDetalleSchema),
});
export type BusquedaResponse = z.infer<typeof busquedaResponseSchema>;
