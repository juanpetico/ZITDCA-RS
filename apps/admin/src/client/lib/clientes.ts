import {
  busquedaResponseSchema,
  clienteDetalleSchema,
  clientesResponseSchema,
  vehiculoDetalleSchema,
  type ClienteInput,
  type TipoCliente,
  type VehiculoInput,
} from '@zitdcars/shared';
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export const clavesClientes = {
  todo: ['clientes'] as const,
  lista: (q: string, tipo: TipoCliente | 'todos') => ['clientes', 'lista', q, tipo] as const,
  detalle: (id: string) => ['clientes', 'detalle', id] as const,
  vehiculo: (id: string) => ['clientes', 'vehiculo', id] as const,
  busqueda: (q: string) => ['clientes', 'buscar', q] as const,
};

export const clientesQuery = (q: string, tipo: TipoCliente | 'todos') =>
  queryOptions({
    queryKey: clavesClientes.lista(q, tipo),
    queryFn: () => {
      const params = new URLSearchParams({ limit: '200' });
      if (q.trim()) params.set('q', q.trim());
      if (tipo !== 'todos') params.set('tipo', tipo);
      return api(`/api/clientes?${params}`, clientesResponseSchema);
    },
    placeholderData: keepPreviousData,
  });

export const clienteQuery = (id: string) =>
  queryOptions({
    queryKey: clavesClientes.detalle(id),
    queryFn: () => api(`/api/clientes/${encodeURIComponent(id)}`, clienteDetalleSchema),
  });

export const vehiculoQuery = (id: string) =>
  queryOptions({
    queryKey: clavesClientes.vehiculo(id),
    queryFn: () => api(`/api/vehiculos/${encodeURIComponent(id)}`, vehiculoDetalleSchema),
  });

export const busquedaQuery = (q: string) =>
  queryOptions({
    queryKey: clavesClientes.busqueda(q),
    queryFn: () => api(`/api/buscar?${new URLSearchParams({ q })}`, busquedaResponseSchema),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });

/** Invalida todo lo de clientes/vehículos tras un cambio (listados, fichas y búsquedas). */
function useInvalidar() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: clavesClientes.todo });
}

export function useGuardarCliente(id?: string) {
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (datos: ClienteInput) =>
      id
        ? api(`/api/clientes/${encodeURIComponent(id)}`, clienteDetalleSchema, { method: 'PUT', body: datos })
        : api('/api/clientes', clienteDetalleSchema, { method: 'POST', body: datos }),
    onSuccess: invalidar,
  });
}

export function useBorrarCliente() {
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (id: string) => api(`/api/clientes/${encodeURIComponent(id)}`, undefined, { method: 'DELETE' }),
    onSuccess: invalidar,
  });
}

export function useGuardarVehiculo(id?: string) {
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (datos: VehiculoInput) =>
      id
        ? api(`/api/vehiculos/${encodeURIComponent(id)}`, vehiculoDetalleSchema, { method: 'PUT', body: datos })
        : api('/api/vehiculos', vehiculoDetalleSchema, { method: 'POST', body: datos }),
    onSuccess: invalidar,
  });
}

export function useBorrarVehiculo() {
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (id: string) => api(`/api/vehiculos/${encodeURIComponent(id)}`, undefined, { method: 'DELETE' }),
    onSuccess: invalidar,
  });
}

/** Marcas frecuentes en Chile, para autocompletar. */
export const MARCAS = [
  'Audi', 'BMW', 'BYD', 'Changan', 'Chery', 'Chevrolet', 'Citroën', 'DFSK', 'Dodge', 'Fiat', 'Ford', 'Geely',
  'Great Wall', 'Haval', 'Honda', 'Hyundai', 'JAC', 'Jeep', 'Kia', 'Lexus', 'Mahindra', 'Maxus', 'Mazda',
  'Mercedes-Benz', 'MG', 'Mitsubishi', 'Nissan', 'Opel', 'Peugeot', 'Ram', 'Renault', 'Seat', 'Skoda', 'SsangYong',
  'Subaru', 'Suzuki', 'Toyota', 'Volkswagen', 'Volvo',
];
