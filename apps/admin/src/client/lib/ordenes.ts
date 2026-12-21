import {
  ordenDetalleSchema,
  ordenesResponseSchema,
  type OrdenCambios,
  type OrdenDetalle,
  type OrdenInput,
  type OrdenItemInput,
  type TipoFoto,
} from '@zitdcars/shared';
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './api';

export type FiltroOrdenes = { estado?: string; q?: string; vehiculoId?: string; clienteId?: string };

export const clavesOrdenes = {
  todo: ['ordenes'] as const,
  lista: (f: FiltroOrdenes) => ['ordenes', 'lista', f] as const,
  detalle: (id: string) => ['ordenes', 'detalle', id] as const,
};

export const ordenesQuery = (f: FiltroOrdenes) =>
  queryOptions({
    queryKey: clavesOrdenes.lista(f),
    queryFn: () => {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(f)) if (v) params.set(k, v);
      return api(`/api/ordenes?${params}`, ordenesResponseSchema);
    },
    placeholderData: keepPreviousData,
  });

export const ordenQuery = (id: string) =>
  queryOptions({
    queryKey: clavesOrdenes.detalle(id),
    queryFn: () => api(`/api/ordenes/${encodeURIComponent(id)}`, ordenDetalleSchema),
  });

/**
 * Las mutaciones de una orden devuelven el detalle actualizado: se guarda directo en la caché
 * (sin volver a pedirlo) y se invalidan los listados.
 */
function useActualizarOrden() {
  const queryClient = useQueryClient();
  return (o: OrdenDetalle) => {
    queryClient.setQueryData(clavesOrdenes.detalle(o.id), o);
    // Listados y fichas de otras órdenes: un cambio de elevador puede bajar a otro auto.
    void queryClient.invalidateQueries({
      queryKey: clavesOrdenes.todo,
      predicate: (q) => q.queryKey[1] === 'lista' || (q.queryKey[1] === 'detalle' && q.queryKey[2] !== o.id),
    });
  };
}

const ruta = (id: string, resto = '') => `/api/ordenes/${encodeURIComponent(id)}${resto}`;

export function useCrearOrden() {
  const actualizar = useActualizarOrden();
  return useMutation({
    mutationFn: (datos: OrdenInput) => api('/api/ordenes', ordenDetalleSchema, { method: 'POST', body: datos }),
    onSuccess: actualizar,
  });
}

export function useCambiarOrden(id: string) {
  const actualizar = useActualizarOrden();
  return useMutation({
    mutationFn: (cambios: OrdenCambios) => api(ruta(id), ordenDetalleSchema, { method: 'PATCH', body: cambios }),
    onSuccess: actualizar,
  });
}

export function useAgregarNota(id: string) {
  const actualizar = useActualizarOrden();
  return useMutation({
    mutationFn: (texto: string) => api(ruta(id, '/notas'), ordenDetalleSchema, { method: 'POST', body: { texto } }),
    onSuccess: actualizar,
  });
}

export function useGuardarItem(ordenId: string) {
  const actualizar = useActualizarOrden();
  return useMutation({
    mutationFn: ({ itemId, ...datos }: OrdenItemInput & { itemId?: string }) =>
      itemId
        ? api(ruta(ordenId, `/items/${encodeURIComponent(itemId)}`), ordenDetalleSchema, { method: 'PUT', body: datos })
        : api(ruta(ordenId, '/items'), ordenDetalleSchema, { method: 'POST', body: datos }),
    onSuccess: actualizar,
  });
}

export function useQuitarItem(ordenId: string) {
  const actualizar = useActualizarOrden();
  return useMutation({
    mutationFn: (itemId: string) =>
      api(ruta(ordenId, `/items/${encodeURIComponent(itemId)}`), ordenDetalleSchema, { method: 'DELETE' }),
    onSuccess: actualizar,
  });
}

/** Sube una foto ya comprimida (multipart). `api()` envía JSON, así que aquí va un fetch propio. */
export function useSubirFoto(ordenId: string) {
  const actualizar = useActualizarOrden();
  return useMutation({
    mutationFn: async ({ foto, miniatura, tipo }: { foto: Blob; miniatura: Blob; tipo: TipoFoto }) => {
      const form = new FormData();
      const ext = foto.type === 'image/webp' ? 'webp' : 'jpg';
      form.set('foto', foto, `foto.${ext}`);
      form.set('miniatura', miniatura, `miniatura.${ext}`);
      form.set('tipo', tipo);
      let res: Response;
      try {
        res = await fetch(ruta(ordenId, '/fotos'), { method: 'POST', body: form, credentials: 'same-origin' });
      } catch {
        throw new ApiError(0, 'sin_conexion');
      }
      const data: unknown = await res.json().catch(() => ({}));
      if (!res.ok) {
        const e = data as { error?: string; campos?: Record<string, string> };
        throw new ApiError(res.status, e.error ?? 'error_desconocido', undefined, e.campos ?? {});
      }
      return ordenDetalleSchema.parse(data);
    },
    onSuccess: actualizar,
  });
}

export function useBorrarFoto() {
  const actualizar = useActualizarOrden();
  return useMutation({
    mutationFn: (fotoId: string) => api(`/api/fotos/${encodeURIComponent(fotoId)}`, ordenDetalleSchema, { method: 'DELETE' }),
    onSuccess: actualizar,
  });
}

export const urlFoto = (id: string, miniatura = false) => `/api/fotos/${encodeURIComponent(id)}${miniatura ? '?min=1' : ''}`;

/** Mensajes de WhatsApp prellenados según el momento de la orden. */
export function mensajesWhatsApp(o: OrdenDetalle): { etiqueta: string; texto: string }[] {
  const nombre = o.cliente.nombre.split(' ')[0] ?? '';
  const auto = `${o.vehiculo.marca} ${o.vehiculo.modelo}`;
  return [
    { etiqueta: 'Está listo', texto: `Hola ${nombre}, te escribimos de ZIT'DCA RS: tu ${auto} ya está listo para retirar. ¡Te esperamos!` },
    { etiqueta: 'Lo recibimos', texto: `Hola ${nombre}, te escribimos de ZIT'DCA RS: recibimos tu ${auto}. Te avisamos apenas tengamos el diagnóstico.` },
    { etiqueta: 'Falta un repuesto', texto: `Hola ${nombre}, te escribimos de ZIT'DCA RS: estamos esperando un repuesto para tu ${auto}. Te avisamos apenas llegue.` },
    { etiqueta: 'Mensaje libre', texto: `Hola ${nombre}, te escribimos de ZIT'DCA RS por tu ${auto}: ` },
  ];
}

/** Cambia de qué momento es una foto ya subida (recepción, antes o después). */
export function useCambiarTipoFoto() {
  const actualizar = useActualizarOrden();
  return useMutation({
    mutationFn: ({ fotoId, tipo }: { fotoId: string; tipo: TipoFotoOrden }) =>
      api(`/api/fotos/${encodeURIComponent(fotoId)}`, ordenDetalleSchema, { method: 'PATCH', body: { tipo } }),
    onSuccess: actualizar,
  });
}

/** Los tipos que se eligen en la orden (el respaldo de presupuestos va aparte). */
export type TipoFotoOrden = 'recepcion' | 'antes' | 'despues';
