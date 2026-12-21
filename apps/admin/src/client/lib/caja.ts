import {
  cuentaOrdenSchema,
  diaCajaSchema,
  movimientoSchema,
  movimientosResponseSchema,
  porCobrarResponseSchema,
  type CierreInput,
  type DiaCaja,
  type Movimiento,
  type MovimientoInput,
} from '@zitdcars/shared';
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { clavesOrdenes } from './ordenes';

export type FiltroMovimientos = {
  desde?: string;
  hasta?: string;
  tipo?: string;
  medio?: string;
  q?: string;
  anulados?: boolean;
  ordenId?: string;
};

export const clavesCaja = {
  todo: ['caja'] as const,
  dia: (dia: string) => ['caja', 'dia', dia] as const,
  movimientos: (f: FiltroMovimientos) => ['caja', 'movimientos', f] as const,
  porCobrar: ['caja', 'por-cobrar'] as const,
  cuenta: (ordenId: string) => ['caja', 'cuenta', ordenId] as const,
};

export function paramsMovimientos(f: FiltroMovimientos): URLSearchParams {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v === true) params.set(k, '1');
    else if (typeof v === 'string' && v) params.set(k, v);
  }
  return params;
}

/** URL del CSV con los mismos filtros (descarga directa: la cookie de sesión viaja sola). */
export const urlCsv = (f: FiltroMovimientos) => `/api/caja/movimientos.csv?${paramsMovimientos(f)}`;

export const movimientosQuery = (f: FiltroMovimientos) =>
  queryOptions({
    queryKey: clavesCaja.movimientos(f),
    queryFn: () => api(`/api/caja/movimientos?${paramsMovimientos(f)}`, movimientosResponseSchema),
    placeholderData: keepPreviousData,
  });

export const diaCajaQuery = (dia: string) =>
  queryOptions({
    queryKey: clavesCaja.dia(dia),
    queryFn: () => api(`/api/caja/dia/${dia}`, diaCajaSchema),
    placeholderData: keepPreviousData,
  });

export const porCobrarQuery = queryOptions({
  queryKey: clavesCaja.porCobrar,
  queryFn: () => api('/api/caja/por-cobrar', porCobrarResponseSchema),
});

export const cuentaOrdenQuery = (ordenId: string) =>
  queryOptions({
    queryKey: clavesCaja.cuenta(ordenId),
    queryFn: () => api(`/api/ordenes/${encodeURIComponent(ordenId)}/cuenta`, cuentaOrdenSchema),
  });

/** Tras registrar o anular: todo lo de caja, y la orden (su bitácora suma el pago). */
function useRefrescar() {
  const queryClient = useQueryClient();
  return (m: Pick<Movimiento, 'ordenId'>) => {
    void queryClient.invalidateQueries({ queryKey: clavesCaja.todo });
    if (m.ordenId) void queryClient.invalidateQueries({ queryKey: clavesOrdenes.detalle(m.ordenId) });
  };
}

export function useRegistrarMovimiento() {
  const refrescar = useRefrescar();
  return useMutation({
    mutationFn: (datos: MovimientoInput) => api('/api/caja/movimientos', movimientoSchema, { method: 'POST', body: datos }),
    onSuccess: refrescar,
  });
}

export function useAnularMovimiento() {
  const refrescar = useRefrescar();
  return useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo: string }) =>
      api(`/api/caja/movimientos/${encodeURIComponent(id)}/anular`, movimientoSchema, { method: 'POST', body: { motivo } }),
    onSuccess: refrescar,
  });
}

function useGuardarDia() {
  const queryClient = useQueryClient();
  return (d: DiaCaja) => {
    queryClient.setQueryData(clavesCaja.dia(d.dia), d);
    void queryClient.invalidateQueries({ queryKey: clavesCaja.todo, predicate: (q) => q.queryKey[1] !== 'dia' || q.queryKey[2] !== d.dia });
  };
}

export function useCerrarCaja() {
  const guardar = useGuardarDia();
  return useMutation({
    mutationFn: (datos: CierreInput) => api('/api/caja/cierres', diaCajaSchema, { method: 'POST', body: datos }),
    onSuccess: guardar,
  });
}

export function useAnularCierre() {
  const guardar = useGuardarDia();
  return useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo: string }) =>
      api(`/api/caja/cierres/${encodeURIComponent(id)}/anular`, diaCajaSchema, { method: 'POST', body: { motivo } }),
    onSuccess: guardar,
  });
}
