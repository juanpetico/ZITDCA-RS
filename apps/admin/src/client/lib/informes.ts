import {
  enlaceInformeSchema,
  formatearNumeroOrden,
  informeSchema,
  type EnlaceInformeInput,
  type Informe,
  type OpcionesInforme,
} from '@zitdcars/shared';
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { clavesOrdenes } from './ordenes';

/** Filtros del historial tal como viajan en la URL de /informes y en la query de la API. */
export type FiltroInforme = {
  clienteId: string;
  vehiculoIds: string[];
  desde: string;
  hasta: string;
} & OpcionesInforme;

export const OPCIONES_POR_DEFECTO: OpcionesInforme = { precios: true, fotos: true, km: true };

/** Query string del historial: solo lo que no es el valor por defecto. */
export function paramsHistorial(f: FiltroInforme): URLSearchParams {
  const p = new URLSearchParams({ clienteId: f.clienteId });
  if (f.vehiculoIds.length) p.set('vehiculoIds', f.vehiculoIds.join(','));
  if (f.desde) p.set('desde', f.desde);
  if (f.hasta) p.set('hasta', f.hasta);
  return conOpciones(p, f);
}

function conOpciones(p: URLSearchParams, o: OpcionesInforme): URLSearchParams {
  if (!o.precios) p.set('precios', '0');
  if (!o.fotos) p.set('fotos', '0');
  if (!o.km) p.set('km', '0');
  return p;
}

export const clavesInformes = {
  historial: (f: FiltroInforme) => ['informes', 'historial', f] as const,
  entrega: (ordenId: string, o: OpcionesInforme) => ['informes', 'entrega', ordenId, o] as const,
  publico: (token: string) => ['publico', 'informe', token] as const,
};

export const historialQuery = (f: FiltroInforme) =>
  queryOptions({
    queryKey: clavesInformes.historial(f),
    queryFn: () => api(`/api/informes/historial?${paramsHistorial(f)}`, informeSchema),
    placeholderData: keepPreviousData,
  });

export const entregaQuery = (ordenId: string, o: OpcionesInforme) =>
  queryOptions({
    queryKey: clavesInformes.entrega(ordenId, o),
    queryFn: () => api(`/api/informes/entrega/${encodeURIComponent(ordenId)}?${conOpciones(new URLSearchParams(), o)}`, informeSchema),
    placeholderData: keepPreviousData,
  });

export const informePublicoQuery = (token: string) =>
  queryOptions({
    queryKey: clavesInformes.publico(token),
    queryFn: () => api(`/api/i/${encodeURIComponent(token)}`, informeSchema),
    retry: false,
  });

/** Fotos del informe: con sesión, la ruta del admin; en el link público, la del token. */
export type UrlFotoInforme = (fotoId: string, miniatura?: boolean) => string;

export const urlFotoPublica =
  (token: string): UrlFotoInforme =>
  (fotoId, miniatura = false) =>
    `/api/i/${encodeURIComponent(token)}/fotos/${encodeURIComponent(fotoId)}${miniatura ? '?min=1' : ''}`;

/** Crea un link /i/<token>. El de entrega anula el anterior y queda en la bitácora de la orden. */
export function useCrearEnlaceInforme() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (datos: EnlaceInformeInput) => api('/api/informes/enlaces', enlaceInformeSchema, { method: 'POST', body: datos }),
    onSuccess: (_r, datos) => {
      if (datos.tipo === 'entrega') void queryClient.invalidateQueries({ queryKey: clavesOrdenes.detalle(datos.ordenId) });
    },
  });
}

export const urlInforme = (token: string) => `${window.location.origin}/i/${token}`;

const fechaLarga = (iso: string) =>
  new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', timeZone: 'America/Santiago' }).format(new Date(iso));

/** Datos mínimos para el mensaje de WhatsApp (salen del informe o de la ficha de la orden). */
export type DatosMensaje = {
  tipo: Informe['tipo'];
  cliente: { nombre: string; tipo: 'persona' | 'empresa' };
  numeroOrden?: number;
  vehiculos: { marca: string; modelo: string }[];
};

export const datosMensaje = (inf: Informe): DatosMensaje => ({
  tipo: inf.tipo,
  cliente: inf.cliente,
  numeroOrden: inf.ordenes[0]?.numero,
  vehiculos: inf.vehiculos,
});

/** Texto del WhatsApp con el link. A una persona se le saluda por su nombre de pila. */
export function mensajeInforme(d: DatosMensaje, url: string, expiraAt: string): string {
  const nombre = d.cliente.tipo === 'persona' ? (d.cliente.nombre.split(/\s+/)[0] ?? '') : '';
  const saludo = nombre ? `Hola ${nombre}` : 'Hola';
  const v = d.vehiculos.length === 1 ? d.vehiculos[0]! : null;
  if (d.tipo === 'entrega') {
    const auto = v ? `tu ${v.marca} ${v.modelo}` : 'tu vehículo';
    const numero = d.numeroOrden ? ` (${formatearNumeroOrden(d.numeroOrden)})` : '';
    return `${saludo}, te dejamos el informe de entrega de ${auto}${numero}: trabajos realizados, fotos y la recomendación para la próxima visita.\n${url}\nEl link funciona hasta el ${fechaLarga(expiraAt)}. ¡Gracias por preferirnos!`;
  }
  const autos = v ? ` de tu ${v.marca} ${v.modelo}` : '';
  return `${saludo}, te dejamos el historial de mantenciones${autos} en ZIT'DCA RS.\n${url}\nEl link funciona hasta el ${fechaLarga(expiraAt)}.`;
}
