import { diaSchema, formatearPatente, formatearTelefono, type ClienteListado } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { Building2Icon, FileTextIcon, Loader2Icon, PrinterIcon, SearchIcon, UserRoundIcon, XIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { z } from 'zod';
import { Encabezado } from '@/components/encabezado';
import { CompartirInforme } from '@/components/informes/compartir-informe';
import { DocumentoInforme } from '@/components/informes/documento-informe';
import { OpcionesInforme } from '@/components/informes/opciones-informe';
import { SelectorFecha } from '@/components/selector-fecha';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebounced } from '@/hooks/use-debounced';
import { ApiError, mensajeDeError } from '@/lib/api';
import { clienteQuery, clientesQuery } from '@/lib/clientes';
import { datosMensaje, historialQuery, type FiltroInforme } from '@/lib/informes';
import { urlFoto } from '@/lib/ordenes';

/** Sin fotos/precios/km = `false`; ausente = incluir. Así la URL queda corta. */
const apagado = z.literal(false).optional().catch(undefined);

const busquedaSchema = z.object({
  cliente: z.string().max(40).optional().catch(undefined),
    vehiculos: z.array(z.string().max(40)).max(50).optional().catch(undefined),
    desde: diaSchema.optional().catch(undefined),
    hasta: diaSchema.optional().catch(undefined),
    precios: apagado,
    fotos: apagado,
    km: apagado,
});
type Busqueda = z.infer<typeof busquedaSchema>;

export const Route = createFileRoute('/_app/informes/')({
  validateSearch: busquedaSchema,
  component: Informes,
});

function Informes() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const cambiar = (cambios: Partial<Busqueda>) => void navigate({ search: (s) => ({ ...s, ...cambios }), replace: true });

  const filtro: FiltroInforme | null = search.cliente
    ? {
        clienteId: search.cliente,
        vehiculoIds: search.vehiculos ?? [],
        desde: search.desde ?? '',
        hasta: search.hasta ?? '',
        precios: search.precios !== false,
        fotos: search.fotos !== false,
        km: search.km !== false,
      }
    : null;

  return (
    <>
      <div className="print:hidden">
        <Encabezado titulo="Informes" detalle="Historial de un cliente o empresa para imprimir, guardar en PDF o mandar por WhatsApp" />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="grid items-start gap-5 rounded-xl md:grid-cols-2 xl:flex xl:flex-col border border-sidebar-border bg-card p-4 md:p-5 xl:sticky xl:top-6 print:hidden">
          <SelectorCliente
            clienteId={search.cliente}
            onCambio={(id) => cambiar({ cliente: id, vehiculos: undefined })}
          />
          {filtro && <Filtros filtro={filtro} search={search} cambiar={cambiar} />}
        </aside>
        {filtro ? <Vista filtro={filtro} /> : <SinCliente />}
      </div>
    </>
  );
}

function SinCliente() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-16 text-center print:hidden">
      <FileTextIcon className="size-9 text-muted-foreground" aria-hidden="true" />
      <p className="font-heading text-lg font-semibold tracking-wide">Elige un cliente o empresa</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        El informe junta los trabajos de sus vehículos. Puedes filtrar por fechas y vehículos, y quitar precios, fotos o kilometraje.
      </p>
    </div>
  );
}

/** Buscador de cliente. Con uno elegido, muestra su nombre y "Cambiar". */
function SelectorCliente({ clienteId, onCambio }: { clienteId: string | undefined; onCambio(id: string | undefined): void }) {
  const id = useId();
  const [q, setQ] = useState('');
  const debounced = useDebounced(q.trim(), 200);
  const elegido = useQuery({ ...clienteQuery(clienteId ?? ''), enabled: !!clienteId });
  const lista = useQuery({ ...clientesQuery(debounced, 'todos'), enabled: !clienteId && debounced.length > 0 });

  if (clienteId) {
    const c = elegido.data;
    const Icono = c?.tipo === 'empresa' ? Building2Icon : UserRoundIcon;
    return (
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Cliente o empresa</span>
        <div className="flex items-center gap-3 rounded-lg bg-secondary px-3 py-2.5">
          <Icono className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="flex min-w-0 flex-1 flex-col">
            {c ? (
              <>
                <span className="truncate text-sm font-semibold">{c.nombre}</span>
                <span className="text-xs text-muted-foreground">{formatearTelefono(c.telefono)}</span>
              </>
            ) : elegido.isError ? (
              <span className="text-sm text-destructive">{mensajeDeError(elegido.error)}</span>
            ) : (
              <Skeleton className="h-9 w-full" />
            )}
          </div>
          <Button variant="ghost" size="icon" aria-label="Cambiar cliente" onClick={() => onCambio(undefined)}>
            <XIcon />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${id}-q`}>Cliente o empresa</Label>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          id={`${id}-q`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Nombre, RUT, teléfono o patente"
          className="pl-9"
          autoComplete="off"
          autoFocus
        />
      </div>
      {lista.isFetching && !lista.data && <Skeleton className="h-24 w-full" />}
      {lista.data && debounced && (
        <ul className="flex max-h-80 flex-col overflow-y-auto rounded-lg border border-sidebar-border" aria-label="Resultados">
          {lista.data.clientes.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted-foreground">Sin resultados</li>}
          {lista.data.clientes.map((c: ClienteListado) => (
            <li key={c.id} className="border-b border-sidebar-border last:border-0">
              <button type="button" onClick={() => onCambio(c.id)} className="flex w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left hover:bg-realce">
                <span className="text-sm font-semibold">{c.nombre}</span>
                <span className="text-xs text-muted-foreground">
                  {c.patentes.length ? c.patentes.map(formatearPatente).join(' · ') : 'Sin vehículos'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Filtros({ filtro, search, cambiar }: { filtro: FiltroInforme; search: Busqueda; cambiar(c: Partial<Busqueda>): void }) {
  const id = useId();
  const { data: cliente } = useQuery(clienteQuery(filtro.clienteId));
  const vehiculos = cliente?.vehiculos ?? [];
  const elegidos = new Set(filtro.vehiculoIds);

  /** Sin filtro = todos marcados. Siempre queda al menos uno marcado. */
  function alternar(vid: string) {
    const s = elegidos.size === 0 ? new Set(vehiculos.map((v) => v.id)) : new Set(elegidos);
    if (s.has(vid)) s.delete(vid);
    else s.add(vid);
    if (s.size === 0) return;
    cambiar({ vehiculos: s.size === vehiculos.length ? undefined : [...s] });
  }

  return (
    <>
      {vehiculos.length > 1 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Vehículos</legend>
          {vehiculos.map((v) => (
            <div key={v.id} className="flex items-center gap-3">
              <Checkbox
                id={`${id}-v-${v.id}`}
                checked={elegidos.size === 0 || elegidos.has(v.id)}
                onCheckedChange={() => alternar(v.id)}
                className="size-5"
              />
              <Label htmlFor={`${id}-v-${v.id}`} className="font-normal">
                <span className="font-mono font-semibold tracking-wider">{formatearPatente(v.patente)}</span>
                <span className="text-muted-foreground">
                  {v.marca} {v.modelo}
                </span>
              </Label>
            </div>
          ))}
        </fieldset>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Período (fecha de ingreso)</legend>
        <div className="grid grid-cols-2 gap-2">
          <SelectorFecha
            value={search.desde ?? ''}
            onChange={(d) => cambiar({ desde: d || undefined })}
            max={search.hasta}
            placeholder="Desde"
            aria-label="Desde"
            borrable
          />
          <SelectorFecha
            value={search.hasta ?? ''}
            onChange={(d) => cambiar({ hasta: d || undefined })}
            min={search.desde}
            placeholder="Hasta"
            aria-label="Hasta"
            borrable
          />
        </div>
        {(search.desde || search.hasta) && (
          <Button variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={() => cambiar({ desde: undefined, hasta: undefined })}>
            Todo el historial
          </Button>
        )}
      </fieldset>

      <OpcionesInforme
        opciones={filtro}
        onCambio={(o) => cambiar({ precios: o.precios ? undefined : false, fotos: o.fotos ? undefined : false, km: o.km ? undefined : false })}
      />
    </>
  );
}

function Vista({ filtro }: { filtro: FiltroInforme }) {
  const { data, isPending, isError, error, isFetching } = useQuery(historialQuery(filtro));
  const vacio = data?.ordenes.length === 0;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-4 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => window.print()} disabled={!data || vacio}>
            <PrinterIcon aria-hidden="true" /> Imprimir o PDF
          </Button>
          {isFetching && <Loader2Icon className="size-4 animate-spin text-muted-foreground" aria-label="Actualizando" />}
        </div>
        <CompartirInforme
          pedido={{
            tipo: 'historial',
            clienteId: filtro.clienteId,
            vehiculoIds: filtro.vehiculoIds.length ? filtro.vehiculoIds : undefined,
            desde: filtro.desde || undefined,
            hasta: filtro.hasta || undefined,
            precios: filtro.precios,
            fotos: filtro.fotos,
            km: filtro.km,
          }}
          telefono={data?.cliente.telefono}
          mensaje={data && datosMensaje(data)}
          deshabilitado={vacio}
        />
        <p className="text-xs text-muted-foreground">
          Para PDF: «Imprimir o PDF» y elige «Guardar como PDF» como impresora. El link de WhatsApp dura 30 días.
        </p>
      </div>

      {isPending && <Skeleton className="h-[480px] w-full rounded-xl" />}
      {isError && (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {error instanceof ApiError && error.status === 404 ? 'El cliente no existe.' : mensajeDeError(error)}
        </p>
      )}
      {data && <DocumentoInforme informe={data} urlFoto={urlFoto} />}
    </div>
  );
}
