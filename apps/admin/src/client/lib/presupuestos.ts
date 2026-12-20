import {
  TALLER,
  enlaceResponseSchema,
  formatearCLP,
  formatearNumeroPresupuesto,
  presupuestoDetalleSchema,
  presupuestoPublicoSchema,
  presupuestosResponseSchema,
  type DecisionCliente,
  type DecisionManual,
  type OrdenItemInput,
  type PresupuestoDetalle,
  type PresupuestoInput,
} from '@zitdcars/shared';
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './api';
import { clavesOrdenes } from './ordenes';

export type FiltroPresupuestos = { estado?: string; q?: string; ordenId?: string; clienteId?: string };

export const clavesPresupuestos = {
  todo: ['presupuestos'] as const,
  lista: (f: FiltroPresupuestos) => ['presupuestos', 'lista', f] as const,
  detalle: (id: string) => ['presupuestos', 'detalle', id] as const,
  publico: (token: string) => ['publico', token] as const,
};

const ruta = (id: string, resto = '') => `/api/presupuestos/${encodeURIComponent(id)}${resto}`;

export const presupuestosQuery = (f: FiltroPresupuestos) =>
  queryOptions({
    queryKey: clavesPresupuestos.lista(f),
    queryFn: () => {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(f)) if (v) params.set(k, v);
      return api(`/api/presupuestos?${params}`, presupuestosResponseSchema);
    },
    placeholderData: keepPreviousData,
  });

export const presupuestoQuery = (id: string) =>
  queryOptions({ queryKey: clavesPresupuestos.detalle(id), queryFn: () => api(ruta(id), presupuestoDetalleSchema) });

/** Guarda el detalle devuelto e invalida listados; si viene de una orden, también la orden (pudo cambiar de estado o recibir ítems). */
function useActualizar() {
  const queryClient = useQueryClient();
  return (p: PresupuestoDetalle) => {
    queryClient.setQueryData(clavesPresupuestos.detalle(p.id), p);
    void queryClient.invalidateQueries({ queryKey: clavesPresupuestos.todo, predicate: (q) => q.queryKey[1] === 'lista' });
    if (p.ordenId) void queryClient.invalidateQueries({ queryKey: clavesOrdenes.detalle(p.ordenId) });
    void queryClient.invalidateQueries({ queryKey: clavesOrdenes.todo, predicate: (q) => q.queryKey[1] === 'lista' });
  };
}

export function useCrearPresupuesto() {
  const actualizar = useActualizar();
  return useMutation({
    mutationFn: (datos: PresupuestoInput) => api('/api/presupuestos', presupuestoDetalleSchema, { method: 'POST', body: datos }),
    onSuccess: actualizar,
  });
}

export function useCambiarNotas(id: string) {
  const actualizar = useActualizar();
  return useMutation({
    mutationFn: (notas: string) => api(ruta(id), presupuestoDetalleSchema, { method: 'PATCH', body: { notas } }),
    onSuccess: actualizar,
  });
}

export function useBorrarPresupuesto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (p: PresupuestoDetalle) => api(ruta(p.id), undefined, { method: 'DELETE' }),
    onSuccess: (_, p) => {
      queryClient.removeQueries({ queryKey: clavesPresupuestos.detalle(p.id) });
      void queryClient.invalidateQueries({ queryKey: clavesPresupuestos.todo });
      if (p.ordenId) void queryClient.invalidateQueries({ queryKey: clavesOrdenes.detalle(p.ordenId) });
    },
  });
}

export function useGuardarItemPresupuesto(id: string) {
  const actualizar = useActualizar();
  return useMutation({
    mutationFn: ({ itemId, ...datos }: OrdenItemInput & { itemId?: string }) =>
      itemId
        ? api(ruta(id, `/items/${encodeURIComponent(itemId)}`), presupuestoDetalleSchema, { method: 'PUT', body: datos })
        : api(ruta(id, '/items'), presupuestoDetalleSchema, { method: 'POST', body: datos }),
    onSuccess: actualizar,
  });
}

export function useQuitarItemPresupuesto(id: string) {
  const actualizar = useActualizar();
  return useMutation({
    mutationFn: (itemId: string) => api(ruta(id, `/items/${encodeURIComponent(itemId)}`), presupuestoDetalleSchema, { method: 'DELETE' }),
    onSuccess: actualizar,
  });
}

/** Genera el link (anula el anterior). El token solo existe en esta respuesta. */
export function useGenerarEnlace(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api(ruta(id, '/enlace'), enlaceResponseSchema, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: clavesPresupuestos.todo });
    },
  });
}

export function useAnularEnlace(id: string) {
  const actualizar = useActualizar();
  return useMutation({
    mutationFn: () => api(ruta(id, '/enlace'), presupuestoDetalleSchema, { method: 'DELETE' }),
    onSuccess: actualizar,
  });
}

export function useRegistrarDecision(id: string) {
  const actualizar = useActualizar();
  return useMutation({
    mutationFn: (d: DecisionManual) => api(ruta(id, '/decision'), presupuestoDetalleSchema, { method: 'POST', body: d }),
    onSuccess: actualizar,
  });
}

async function enviarMultipart(url: string, form: FormData): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', body: form, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'sin_conexion');
  }
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data as { error?: string; campos?: Record<string, string> };
    throw new ApiError(res.status, e.error ?? 'error_desconocido', undefined, e.campos ?? {});
  }
  return data;
}

export function useSubirRespaldo(id: string) {
  const actualizar = useActualizar();
  return useMutation({
    mutationFn: async ({ aprobacionId, imagen }: { aprobacionId: string; imagen: Blob }) => {
      const form = new FormData();
      form.set('respaldo', imagen, imagen.type === 'image/webp' ? 'respaldo.webp' : 'respaldo.jpg');
      return presupuestoDetalleSchema.parse(await enviarMultipart(ruta(id, `/aprobaciones/${encodeURIComponent(aprobacionId)}/respaldo`), form));
    },
    onSuccess: actualizar,
  });
}

export const urlRespaldo = (presupuestoId: string, aprobacionId: string) =>
  ruta(presupuestoId, `/aprobaciones/${encodeURIComponent(aprobacionId)}/respaldo`);

export const urlPublica = (token: string) => `${window.location.origin}/p/${token}`;

/** Mensaje de WhatsApp con el link del presupuesto. */
export function mensajePresupuesto(p: PresupuestoDetalle, url: string): string {
  const nombre = p.cliente.tipo === 'empresa' ? '' : ` ${p.cliente.nombre.split(' ')[0] ?? ''}`;
  const auto = p.vehiculo ? ` para tu ${p.vehiculo.marca} ${p.vehiculo.modelo}` : '';
  return (
    `Hola${nombre}, te escribimos de ${TALLER.nombre}. Te enviamos el presupuesto ${formatearNumeroPresupuesto(p.numero)}${auto} ` +
    `por ${formatearCLP(p.total)}. Puedes revisarlo y aprobarlo (todo o una parte) aquí: ${url}`
  );
}

// ── Página pública (sin sesión) ──────────────────────────────────────────────

export const presupuestoPublicoQuery = (token: string) =>
  queryOptions({
    queryKey: clavesPresupuestos.publico(token),
    queryFn: () => api(`/api/p/${encodeURIComponent(token)}`, presupuestoPublicoSchema),
    retry: false,
    staleTime: Infinity,
  });

export function useDecidirPublico(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (d: DecisionCliente) =>
      api(`/api/p/${encodeURIComponent(token)}/decision`, presupuestoPublicoSchema, { method: 'POST', body: d }),
    onSuccess: (p) => queryClient.setQueryData(clavesPresupuestos.publico(token), p),
  });
}
