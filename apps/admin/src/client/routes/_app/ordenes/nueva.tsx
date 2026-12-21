import {
  DANOS_RECEPCION,
  diaChile,
  NIVELES_COMBUSTIBLE,
  formatearNumeroOrden,
  formatearPatente,
  formatearTelefono,
  normalizarPatente,
  ordenInputSchema,
  vehiculoDetalleSchema,
  type TipoTrabajo,
  type VehiculoDetalle,
} from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { CarIcon, CheckIcon, Loader2Icon, SearchIcon, TriangleAlertIcon, XIcon } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Campo, erroresZod } from '@/components/campo';
import { InputNumero } from '@/components/input-numero';
import { Encabezado } from '@/components/encabezado';
import { ChipsTiposTrabajo } from '@/components/ordenes/tipos-trabajo';
import { VehiculoNuevo } from '@/components/ordenes/vehiculo-nuevo';
import { Patente } from '@/components/patente';
import { SelectorFecha } from '@/components/selector-fecha';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, api, mensajeDeError } from '@/lib/api';
import { vehiculoQuery } from '@/lib/clientes';
import { ordenesQuery, useCrearOrden } from '@/lib/ordenes';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/ordenes/nueva')({
  validateSearch: z.object({ vehiculoId: z.string().optional().catch(undefined) }),
  component: Recepcion,
});

/** Busca un vehículo por patente; null si no existe. */
async function buscarPorPatente(patente: string): Promise<VehiculoDetalle | null> {
  try {
    return await api(`/api/vehiculos/patente/${encodeURIComponent(patente)}`, vehiculoDetalleSchema);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

function Recepcion() {
  const { vehiculoId } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [texto, setTexto] = useState('');
  const [patente, setPatente] = useState<string | null>(null);

  // Si se llega desde la ficha de un vehículo, ya viene elegido.
  const desdeFicha = useQuery({ ...vehiculoQuery(vehiculoId ?? ''), enabled: Boolean(vehiculoId) });
  const porPatente = useQuery({
    queryKey: ['recepcion', 'patente', patente],
    queryFn: () => buscarPorPatente(patente!),
    enabled: Boolean(patente) && !vehiculoId,
  });
  const vehiculo = vehiculoId ? desdeFicha.data : porPatente.data;
  const buscando = vehiculoId ? desdeFicha.isPending : porPatente.isFetching;

  function buscar(e: FormEvent) {
    e.preventDefault();
    const p = normalizarPatente(texto);
    if (p.length >= 5) setPatente(p);
  }

  function otraPatente() {
    setPatente(null);
    setTexto('');
    if (vehiculoId) void navigate({ search: {} });
  }

  return (
    <>
      <Encabezado
        titulo="Recibir vehículo"
        detalle={
          <Link to="/ordenes" className="text-link hover:underline">
            ← Órdenes de trabajo
          </Link>
        }
      />

      <div className="flex max-w-3xl flex-col gap-5">
        <Paso numero={1} titulo="Vehículo" listo={Boolean(vehiculo)}>
          {vehiculo ? (
            <VehiculoElegido vehiculo={vehiculo} onCambiar={otraPatente} />
          ) : (
            <>
              <form onSubmit={buscar} className="flex gap-2">
                <Input
                  aria-label="Patente"
                  placeholder="RTPX18"
                  value={texto}
                  onChange={(e) => {
                    setTexto(e.target.value);
                    setPatente(null);
                  }}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={10}
                  autoFocus
                  className="h-14 flex-1 font-heading text-2xl font-semibold tracking-[0.14em] uppercase placeholder:tracking-[0.14em] placeholder:text-muted-foreground/50"
                />
                <Button type="submit" className="h-14 px-5" disabled={normalizarPatente(texto).length < 5 || buscando}>
                  {buscando ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : <SearchIcon aria-hidden="true" />}
                  Buscar
                </Button>
              </form>
              {porPatente.isError && <p className="text-sm text-destructive">{mensajeDeError(porPatente.error)}</p>}
              {patente && porPatente.data === null && (
                <VehiculoNuevo
                  patente={patente}
                  onCreado={(v) => {
                    toast.success(`${formatearPatente(v.patente)} registrado.`);
                    porPatente.refetch();
                  }}
                />
              )}
            </>
          )}
        </Paso>

        {vehiculo && <DatosRecepcion vehiculo={vehiculo} />}
      </div>
    </>
  );
}

function Paso({ numero, titulo, listo, children }: { numero: number; titulo: string; listo?: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby={`paso-${numero}`} className="flex flex-col gap-4 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <h2 id={`paso-${numero}`} className="flex items-center gap-3 font-heading text-lg font-semibold tracking-wide">
        <span
          className={cn(
            'flex size-7 items-center justify-center rounded-full text-sm',
            listo ? 'bg-ok/15 text-ok' : 'bg-primary text-primary-foreground',
          )}
        >
          {listo ? <CheckIcon className="size-4" aria-hidden="true" /> : numero}
        </span>
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function VehiculoElegido({ vehiculo: v, onCambiar }: { vehiculo: VehiculoDetalle; onCambiar(): void }) {
  // ¿Ya está en el taller? Evita abrir dos órdenes para el mismo auto por error.
  const activas = useQuery(ordenesQuery({ estado: 'activas', vehiculoId: v.id }));
  const abierta = activas.data?.ordenes[0];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4 rounded-lg bg-secondary p-3">
        <CarIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex flex-wrap items-baseline gap-x-3">
            <Patente valor={v.patente} className="text-xl" />
            <span className="text-sm text-silver">
              {v.marca} {v.modelo}
              {v.anio && ` ${v.anio}`}
            </span>
          </span>
          <span className="truncate text-[13px] text-muted-foreground">
            {v.cliente.nombre} · {formatearTelefono(v.cliente.telefono)}
          </span>
        </div>
        <Button variant="ghost" size="icon" onClick={onCambiar} aria-label="Cambiar vehículo">
          <XIcon />
        </Button>
      </div>
      {abierta && (
        <Alert>
          <TriangleAlertIcon />
          <AlertDescription>
            Este vehículo ya está en el taller con la{' '}
            <Link to="/ordenes/$ordenId" params={{ ordenId: abierta.id }} className="text-link underline-offset-4 hover:underline">
              {formatearNumeroOrden(abierta.numero)}
            </Link>
            . Puedes abrir otra orden igual si es un trabajo distinto.
          </AlertDescription>
        </Alert>
      )}
      <p className="text-[13px] text-muted-foreground">
        ¿El dueño cambió?{' '}
        <Link to="/vehiculos/$vehiculoId" params={{ vehiculoId: v.id }} className="text-link hover:underline">
          Traspásalo desde la ficha del vehículo
        </Link>{' '}
        antes de recibirlo.
      </p>
    </div>
  );
}

function DatosRecepcion({ vehiculo }: { vehiculo: VehiculoDetalle }) {
  const id = useId();
  const navigate = useNavigate();
  const crear = useCrearOrden();
  const activas = useQuery(ordenesQuery({ estado: 'activas' }));
  const ocupados = new Map((activas.data?.ordenes ?? []).filter((o) => o.elevador).map((o) => [o.elevador!, o]));

  const [km, setKm] = useState('');
  const [combustible, setCombustible] = useState<number | null>(null);
  const [motivo, setMotivo] = useState('');
  const [tipos, setTipos] = useState<TipoTrabajo[]>([]);
  const [danos, setDanos] = useState<string[]>([]);
  const [nota, setNota] = useState('');
  const [elevador, setElevador] = useState<1 | 2 | null>(null);
  const [entrega, setEntrega] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});

  function enviar(e: FormEvent) {
    e.preventDefault();
    const datos = {
      vehiculoId: vehiculo.id,
      km,
      combustible,
      motivoCliente: motivo,
      tiposTrabajo: tipos,
      estadoRecepcion: { danos, nota },
      elevador,
      entregaEstimadaAt: entrega || null,
    };
    const r = ordenInputSchema.safeParse(datos);
    if (!r.success) {
      setErrores(erroresZod(r.error.issues));
      return;
    }
    setErrores({});
    crear.mutate(datos, {
      onSuccess: (o) => {
        toast.success(`${formatearNumeroOrden(o.numero)} creada. Agrega las fotos de recepción.`);
        void navigate({ to: '/ordenes/$ordenId', params: { ordenId: o.id } });
      },
      onError: (err) => {
        if (err instanceof ApiError) setErrores(err.campos);
      },
    });
  }

  return (
    <Paso numero={2} titulo="Recepción">
      <form onSubmit={enviar} noValidate className="flex flex-col gap-5">
        {crear.isError && Object.keys(errores).length === 0 && (
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertDescription>{mensajeDeError(crear.error)}</AlertDescription>
          </Alert>
        )}

        <Campo id={`${id}-motivo`} label="¿Qué pide el cliente?" error={errores.motivoCliente}>
          <Textarea
            id={`${id}-motivo`}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Ej: ruido al frenar, mantención de 60.000 km…"
            autoFocus
          />
        </Campo>

        <Grupo etiqueta="Tipo de trabajo" ayuda="Marca uno o más." error={errores.tiposTrabajo}>
          <ChipsTiposTrabajo value={tipos} onChange={setTipos} />
        </Grupo>

        <div className="grid gap-5 sm:grid-cols-2">
          <Campo id={`${id}-km`} label="Kilometraje" opcional error={errores.km}>
            <InputNumero id={`${id}-km`} value={km} onChange={setKm} maxDigitos={7} placeholder="123.456" />
          </Campo>
          <Campo id={`${id}-entrega`} label="Entrega estimada" opcional error={errores.entregaEstimadaAt}>
            <SelectorFecha id={`${id}-entrega`} value={entrega} onChange={setEntrega} min={diaChile()} borrable placeholder="Sin fecha" />
          </Campo>
        </div>

        <Grupo etiqueta="Combustible">
          <div className="grid grid-cols-5 gap-1.5">
            {NIVELES_COMBUSTIBLE.map((n, i) => (
              <Opcion key={n} activa={combustible === i} onClick={() => setCombustible(combustible === i ? null : i)}>
                {n}
              </Opcion>
            ))}
          </div>
        </Grupo>

        <Grupo etiqueta="Estado al recibir" ayuda="Marca lo que ya traía el auto.">
          <div className="flex flex-wrap gap-1.5">
            {DANOS_RECEPCION.map((d) => {
              const activa = danos.includes(d);
              return (
                <Opcion key={d} activa={activa} onClick={() => setDanos(activa ? danos.filter((x) => x !== d) : [...danos, d])} chip>
                  {activa && <CheckIcon className="size-3.5" aria-hidden="true" />}
                  {d}
                </Opcion>
              );
            })}
          </div>
          <Textarea aria-label="Detalle del estado al recibir" value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={1000} placeholder="Detalle (opcional): dónde, objetos de valor, etc." />
        </Grupo>

        <Grupo etiqueta="Elevador" error={errores.elevador}>
          <div className="grid grid-cols-3 gap-1.5">
            <Opcion activa={elevador === null} onClick={() => setElevador(null)}>
              Sin elevador
            </Opcion>
            {([1, 2] as const).map((n) => {
              const ocupante = ocupados.get(n);
              return (
                <Opcion key={n} activa={elevador === n} onClick={() => setElevador(n)}>
                  <span className="flex flex-col leading-tight">
                    Elevador {n}
                    {ocupante && <span className="text-[11px] font-normal">Ocupado · {formatearPatente(ocupante.vehiculo.patente)}</span>}
                  </span>
                </Opcion>
              );
            })}
          </div>
          {elevador && ocupados.get(elevador) && (
            <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground" role="status">
              <TriangleAlertIcon className="size-4 text-warn" aria-hidden="true" />
              Figura con {formatearPatente(ocupados.get(elevador)!.vehiculo.patente)} ({formatearNumeroOrden(ocupados.get(elevador)!.numero)}). Al recibir
              este auto, esa orden queda sin elevador.
              <Link
                to="/ordenes/$ordenId"
                params={{ ordenId: ocupados.get(elevador)!.id }}
                target="_blank"
                className="text-link underline-offset-4 hover:underline"
              >
                Ver {formatearNumeroOrden(ocupados.get(elevador)!.numero)}
              </Link>
            </p>
          )}
        </Grupo>

        <Button type="submit" size="lg" disabled={crear.isPending} className="h-12 sm:self-start">
          {crear.isPending && <Loader2Icon className="animate-spin" aria-hidden="true" />}
          Crear orden de trabajo
        </Button>
      </form>
    </Paso>
  );
}

function Grupo({ etiqueta, ayuda, error, children }: { etiqueta: string; ayuda?: string; error?: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">
        {etiqueta}
        {ayuda && <span className="ml-2 font-normal text-muted-foreground">{ayuda}</span>}
      </legend>
      {children}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </fieldset>
  );
}

/** Botón de opción con estado presionado (para selecciones táctiles). */
function Opcion({
  activa,
  onClick,
  disabled,
  chip,
  children,
}: {
  activa: boolean;
  onClick(): void;
  disabled?: boolean;
  chip?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={activa}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex min-h-11 items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50',
        chip ? 'px-3' : 'px-2',
        activa ? 'border-primary bg-accent text-foreground' : 'border-border text-sidebar-foreground hover:bg-realce',
      )}
    >
      {children}
    </button>
  );
}
