import {
  ESTADOS_ACTIVOS,
  ESTADOS_ORDEN,
  NIVELES_COMBUSTIBLE,
  NOMBRE_ESTADO,
  formatearNumeroOrden,
  formatearPatente,
  formatearTelefono,
  linkWhatsApp,
  type EstadoOrden,
  type OrdenCambios,
  type OrdenDetalle,
} from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import {
  ArrowRightIcon,
  Building2Icon,
  CheckIcon,
  ChevronDownIcon,
  Loader2Icon,
  MessageCircleIcon,
  PackageXIcon,
  PencilIcon,
  UserRoundIcon,
} from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ChipsTiposTrabajo, EtiquetasTiposTrabajo } from '@/components/ordenes/tipos-trabajo';
import { Campo } from '@/components/campo';
import { InputNumero } from '@/components/input-numero';
import { SelectorFecha } from '@/components/selector-fecha';
import { FichaCargando, FichaError } from '@/components/estado-carga';
import { PagosOrden } from '@/components/caja/pagos-orden';
import { Bitacora } from '@/components/ordenes/bitacora';
import { EstadoBadge } from '@/components/ordenes/estado-orden';
import { FotosOrden } from '@/components/ordenes/fotos-orden';
import { InformeEntregaOrden } from '@/components/ordenes/informe-entrega';
import { ItemsOrden } from '@/components/ordenes/items-orden';
import { Patente } from '@/components/patente';
import { PresupuestosOrden } from '@/components/presupuestos/presupuestos-orden';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, mensajeDeError } from '@/lib/api';
import { fechaHora, numeroAInput } from '@/lib/formato';
import { mensajesWhatsApp, ordenesQuery, ordenQuery, useCambiarOrden } from '@/lib/ordenes';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/ordenes/$ordenId')({
  loader: ({ context, params }) => context.queryClient.prefetchQuery(ordenQuery(params.ordenId)),
  component: DetalleOrden,
});

function DetalleOrden() {
  const { ordenId } = Route.useParams();
  const { data, isPending, isError, error } = useQuery(ordenQuery(ordenId));
  if (isPending) return <FichaCargando />;
  if (isError) return <FichaError error={error} volverA="/ordenes" textoVolver="Volver a órdenes" />;
  return <Orden orden={data} />;
}

/** Flujo normal; "Cancelada" queda aparte. */
const FLUJO: EstadoOrden[] = ['recibido', 'presupuesto', 'en_reparacion', 'listo', 'entregado'];
const siguiente = (e: EstadoOrden) => (e === 'cancelada' ? null : (FLUJO[FLUJO.indexOf(e) + 1] ?? null));

function Orden({ orden: o }: { orden: OrdenDetalle }) {
  const cambiar = useCambiarOrden(o.id);
  const activas = useQuery(ordenesQuery({ estado: 'activas' }));
  const ocupanteDe = (n: number) => activas.data?.ordenes.find((x) => x.elevador === n && x.id !== o.id);
  const [confirmar, setConfirmar] = useState<EstadoOrden | null>(null);
  const proximo = siguiente(o.estado);
  const IconoCliente = o.cliente.tipo === 'empresa' ? Building2Icon : UserRoundIcon;

  function aplicar(cambios: OrdenCambios, exito?: string) {
    cambiar.mutate(cambios, {
      onSuccess: () => exito && toast.success(exito),
      onError: (e) => toast.error(mensajeDeError(e)),
    });
  }

  function aEstado(estado: EstadoOrden) {
    // Entregar y cancelar sacan el auto del taller: se confirman.
    if (estado === 'entregado' || estado === 'cancelada') setConfirmar(estado);
    else aplicar({ estado }, `Estado: ${NOMBRE_ESTADO[estado]}`);
  }

  return (
    <>
      <header className="flex flex-col gap-4">
        <Link to="/ordenes" className="text-[13px] text-link hover:underline">
          ← Órdenes de trabajo
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-heading text-lg font-semibold tracking-wide text-muted-foreground">{formatearNumeroOrden(o.numero)}</span>
              <EstadoBadge estado={o.estado} />
              {o.faltaRepuesto && (
                <span className="inline-flex h-6 items-center gap-1 rounded-full border border-warn/40 px-2 text-xs font-semibold text-warn">
                  <PackageXIcon className="size-3.5" aria-hidden="true" /> Falta repuesto
                </span>
              )}
            </div>
            <h1 className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <Link to="/vehiculos/$vehiculoId" params={{ vehiculoId: o.vehiculo.id }} className="hover:text-link">
                <Patente valor={o.vehiculo.patente} grande className="text-4xl md:text-5xl" />
              </Link>
              <span className="text-lg text-silver">
                {o.vehiculo.marca} {o.vehiculo.modelo}
                {o.vehiculo.anio && ` ${o.vehiculo.anio}`}
              </span>
            </h1>
            <Link
              to="/clientes/$clienteId"
              params={{ clienteId: o.cliente.id }}
              className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
              <IconoCliente className="size-4" aria-hidden="true" />
              {o.cliente.nombre} · {formatearTelefono(o.cliente.telefono)}
            </Link>
          </div>
          <WhatsApp orden={o} />
        </div>
      </header>

      {/* Barra de acciones: lo que más se toca en el día a día. */}
      <section aria-label="Acciones de la orden" className="flex flex-wrap items-center gap-2 rounded-xl border border-sidebar-border bg-card p-3">
        {proximo && (
          <Button onClick={() => aEstado(proximo)} disabled={cambiar.isPending}>
            {cambiar.isPending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : <ArrowRightIcon aria-hidden="true" />}
            {proximo === 'entregado' ? 'Entregar al cliente' : `Pasar a ${NOMBRE_ESTADO[proximo]}`}
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" disabled={cambiar.isPending}>
              Cambiar estado <ChevronDownIcon aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            <DropdownMenuLabel className="text-muted-foreground">Estado actual: {NOMBRE_ESTADO[o.estado]}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {ESTADOS_ORDEN.filter((e) => e !== 'cancelada').map((e) => (
              <DropdownMenuItem key={e} disabled={e === o.estado} onSelect={() => aEstado(e)}>
                {e === o.estado ? <CheckIcon /> : <span className="size-4" />}
                {NOMBRE_ESTADO[e]}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" disabled={o.estado === 'cancelada'} onSelect={() => aEstado('cancelada')}>
              <span className="size-4" />
              Cancelar orden
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="outline"
          aria-pressed={o.faltaRepuesto}
          onClick={() => aplicar({ faltaRepuesto: !o.faltaRepuesto })}
          disabled={cambiar.isPending}
          className={cn(o.faltaRepuesto && 'border-warn/60 bg-warn/10 text-warn hover:bg-warn/15 hover:text-warn')}
        >
          <PackageXIcon aria-hidden="true" />
          {o.faltaRepuesto ? 'Falta repuesto' : 'Marcar falta repuesto'}
        </Button>
        {ESTADOS_ACTIVOS.includes(o.estado) && (
          <div role="radiogroup" aria-label="Elevador" className="ml-auto flex items-center gap-1 rounded-lg bg-sidebar p-1">
            {([null, 1, 2] as const).map((n) => (
              <button
                key={String(n)}
                type="button"
                role="radio"
                aria-checked={o.elevador === n}
                disabled={cambiar.isPending}
                title={n !== null && ocupanteDe(n) ? `Figura con ${formatearPatente(ocupanteDe(n)!.vehiculo.patente)}: al elegirlo, esa orden queda sin elevador` : undefined}
                onClick={() => {
                  if (o.elevador === n) return;
                  const ocupante = n !== null ? ocupanteDe(n) : undefined;
                  aplicar(
                    { elevador: n },
                    ocupante ? `Elevador ${n}. La ${formatearNumeroOrden(ocupante.numero)} (${formatearPatente(ocupante.vehiculo.patente)}) quedó sin elevador.` : undefined,
                  );
                }}
                className={cn(
                  'h-9 rounded-md px-3 text-xs font-semibold transition-colors',
                  o.elevador === n ? 'bg-primary text-primary-foreground' : 'text-sidebar-foreground hover:bg-realce',
                )}
              >
                {n === null ? 'Sin elevador' : `Elevador ${n}`}
              </button>
            ))}
          </div>
        )}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-6">
          <ItemsOrden orden={o} />
          <PagosOrden orden={o} />
          <PresupuestosOrden orden={o} />
          {/* Recién recibida y sin fotos: en el celular las fotos van primero. */}
          <div className={cn(o.fotos.length === 0 && 'order-first lg:order-none')}>
            <FotosOrden orden={o} />
          </div>
        </div>
        <div className="flex flex-col gap-6">
          <Recepcion orden={o} />
          {o.estado !== 'cancelada' && <InformeEntregaOrden orden={o} />}
          <NotasInternas orden={o} />
          <Bitacora orden={o} />
        </div>
      </div>

      <AlertDialog open={confirmar !== null} onOpenChange={(a) => !a && setConfirmar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmar === 'entregado' ? '¿Entregar el vehículo?' : '¿Cancelar la orden?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmar === 'entregado'
                ? 'La orden queda como entregada con la fecha de hoy y se libera el elevador. El cobro se registrará en Caja (Fase 5).'
                : 'La orden queda cancelada (no se borra) y se libera el elevador. Puedes volver a abrirla cambiando el estado.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction
              className={cn(confirmar === 'cancelada' && 'bg-destructive text-white hover:bg-destructive/90')}
              onClick={() => confirmar && aplicar({ estado: confirmar }, `Estado: ${NOMBRE_ESTADO[confirmar]}`)}
            >
              {confirmar === 'entregado' ? 'Entregar' : 'Cancelar orden'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function WhatsApp({ orden }: { orden: OrdenDetalle }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <MessageCircleIcon className="text-whatsapp" aria-hidden="true" /> Avisar por WhatsApp <ChevronDownIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-muted-foreground">Abre WhatsApp con el mensaje escrito</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {mensajesWhatsApp(orden).map((m) => (
          <DropdownMenuItem key={m.etiqueta} asChild>
            <a href={linkWhatsApp(orden.cliente.telefono, m.texto)} target="_blank" rel="noopener noreferrer">
              {m.etiqueta}
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Recepcion({ orden: o }: { orden: OrdenDetalle }) {
  const [editar, setEditar] = useState(false);
  return (
    <section aria-labelledby="recepcion" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <div className="flex items-center justify-between">
        <h2 id="recepcion" className="font-heading text-lg font-semibold tracking-wide">
          Recepción
        </h2>
        <Button variant="ghost" size="sm" onClick={() => setEditar(true)}>
          <PencilIcon aria-hidden="true" /> Editar
        </Button>
      </div>
      <p className="text-sm whitespace-pre-line">{o.motivoCliente}</p>
      <EtiquetasTiposTrabajo tipos={o.tiposTrabajo} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <Dato termino="Recibido">{fechaHora(o.ingresoAt)}</Dato>
        <Dato termino="Kilometraje">{o.km != null && `${o.km.toLocaleString('es-CL')} km`}</Dato>
        <Dato termino="Combustible">{o.combustible != null && <Combustible nivel={o.combustible} />}</Dato>
        <Dato termino="Entrega estimada">
          {o.entregaEstimadaAt &&
            new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
              new Date(`${o.entregaEstimadaAt}T12:00:00Z`),
            )}
        </Dato>
        {o.entregadoAt && <Dato termino="Entregado">{fechaHora(o.entregadoAt)}</Dato>}
      </dl>
      {(o.estadoRecepcion.danos.length > 0 || o.estadoRecepcion.nota) && (
        <div className="flex flex-col gap-2 rounded-lg bg-secondary p-3">
          <span className="text-xs font-semibold text-muted-foreground uppercase">Estado al recibir</span>
          {o.estadoRecepcion.danos.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {o.estadoRecepcion.danos.map((d) => (
                <li key={d} className="rounded-full border border-border px-2 py-0.5 text-xs">
                  {d}
                </li>
              ))}
            </ul>
          )}
          {o.estadoRecepcion.nota && <p className="text-sm text-silver">{o.estadoRecepcion.nota}</p>}
        </div>
      )}
      <EditarRecepcion orden={o} open={editar} onOpenChange={setEditar} />
    </section>
  );
}

function Combustible({ nivel }: { nivel: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="flex gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cn('h-3 w-2.5 rounded-sm', i <= nivel ? 'bg-ok' : 'bg-border')} />
        ))}
      </span>
      {NIVELES_COMBUSTIBLE[nivel]}
    </span>
  );
}

function Dato({ termino, children }: { termino: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{termino}</dt>
      <dd>{children || <span className="text-muted-foreground">—</span>}</dd>
    </>
  );
}

function EditarRecepcion({ orden: o, open, onOpenChange }: { orden: OrdenDetalle; open: boolean; onOpenChange(a: boolean): void }) {
  const id = useId();
  const cambiar = useCambiarOrden(o.id);
  const [motivo, setMotivo] = useState(o.motivoCliente);
  const [tipos, setTipos] = useState(o.tiposTrabajo);
  const [km, setKm] = useState(numeroAInput(o.km));
  const [entrega, setEntrega] = useState(o.entregaEstimadaAt ?? '');
  const [errores, setErrores] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setMotivo(o.motivoCliente);
      setTipos(o.tiposTrabajo);
      setKm(numeroAInput(o.km));
      setEntrega(o.entregaEstimadaAt ?? '');
      setErrores({});
    }
  }, [open, o]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl tracking-wide">Editar recepción</DialogTitle>
          <DialogDescription>Los cambios quedan anotados en la bitácora.</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            cambiar.mutate(
              { motivoCliente: motivo, tiposTrabajo: tipos, km, entregaEstimadaAt: entrega || null },
              {
                onSuccess: () => onOpenChange(false),
                onError: (err) => (err instanceof ApiError ? setErrores(err.campos) : toast.error(mensajeDeError(err))),
              },
            );
          }}
        >
          <Campo id={`${id}-motivo`} label="¿Qué pide el cliente?" error={errores.motivoCliente}>
            <Textarea id={`${id}-motivo`} value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} />
          </Campo>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Tipo de trabajo</legend>
            <ChipsTiposTrabajo value={tipos} onChange={setTipos} />
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id={`${id}-km`} label="Kilometraje" opcional error={errores.km}>
              <InputNumero id={`${id}-km`} value={km} onChange={setKm} maxDigitos={7} />
            </Campo>
            <Campo id={`${id}-entrega`} label="Entrega estimada" opcional error={errores.entregaEstimadaAt}>
              <SelectorFecha id={`${id}-entrega`} value={entrega} onChange={setEntrega} borrable placeholder="Sin fecha" />
            </Campo>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={cambiar.isPending}>
              {cambiar.isPending && <Loader2Icon className="animate-spin" aria-hidden="true" />}
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Notas internas: no las ve el cliente. Se guardan solas al salir del campo. */
function NotasInternas({ orden: o }: { orden: OrdenDetalle }) {
  const id = useId();
  const cambiar = useCambiarOrden(o.id);
  const [texto, setTexto] = useState(o.notasInternas ?? '');
  useEffect(() => setTexto(o.notasInternas ?? ''), [o.notasInternas]);
  const sucio = texto.trim() !== (o.notasInternas ?? '');

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <div className="flex items-center justify-between">
        <label htmlFor={`${id}-notas`} className="font-heading text-lg font-semibold tracking-wide">
          Notas internas
        </label>
        <span className="text-xs text-muted-foreground" role="status">
          {cambiar.isPending ? 'Guardando…' : sucio ? 'Sin guardar' : cambiar.isSuccess ? 'Guardado' : ''}
        </span>
      </div>
      <Textarea
        id={`${id}-notas`}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={() => sucio && cambiar.mutate({ notasInternas: texto }, { onError: (e) => toast.error(mensajeDeError(e)) })}
        rows={3}
        maxLength={5000}
        placeholder="Solo para el taller: diagnóstico, proveedor del repuesto, etc."
      />
    </section>
  );
}
