import {
  MEDIOS_PAGO,
  NOMBRE_ESTADO,
  NOMBRE_MEDIO_PAGO,
  diaChile,
  diaSchema,
  formatearCLP,
  formatearNumeroOrden,
  medioPagoSchema,
  tipoMovimientoSchema,
  type DiaCaja,
  type PorCobrar,
  type ResumenCaja,
  type TipoMovimiento,
} from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  LoaderIcon,
  Loader2Icon,
  LockIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
  WalletIcon,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { AnularDialog } from '@/components/caja/anular-dialog';
import { ListaMovimientos } from '@/components/caja/lista-movimientos';
import { NuevoMovimiento, type OrdenElegida } from '@/components/caja/nuevo-movimiento';
import { Campo } from '@/components/campo';
import { Encabezado } from '@/components/encabezado';
import { Opciones } from '@/components/opciones';
import { EstadoBadge } from '@/components/ordenes/estado-orden';
import { Patente } from '@/components/patente';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useDebounced } from '@/hooks/use-debounced';
import { ApiError, mensajeDeError } from '@/lib/api';
import { diaCajaQuery, movimientosQuery, porCobrarQuery, urlCsv, useAnularCierre, useCerrarCaja, type FiltroMovimientos } from '@/lib/caja';
import { fechaHora, formatearMontoInput, haceCuanto, nombreDia, sumarDias } from '@/lib/formato';
import { cn } from '@/lib/utils';

const VISTAS = ['dia', 'historial', 'cobrar'] as const;
type Vista = (typeof VISTAS)[number];

export const Route = createFileRoute('/_app/caja')({
  validateSearch: z.object({
    vista: z.enum(VISTAS).optional().catch(undefined),
    dia: diaSchema.optional().catch(undefined),
    desde: diaSchema.optional().catch(undefined),
    hasta: diaSchema.optional().catch(undefined),
    tipo: tipoMovimientoSchema.optional().catch(undefined),
    medio: medioPagoSchema.optional().catch(undefined),
    q: z.string().max(100).optional().catch(undefined),
    anulados: z.boolean().optional().catch(undefined),
  }),
  component: Caja,
});

type Dialogo = { tipo: TipoMovimiento; orden?: OrdenElegida; total?: number } | null;

function Caja() {
  const { vista = 'dia' } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [dialogo, setDialogo] = useState<Dialogo>(null);

  return (
    <>
      <Encabezado
        titulo="Caja"
        detalle="Ingresos, gastos y cierre del día"
        acciones={
          <>
            <Button variant="outline" onClick={() => setDialogo({ tipo: 'gasto' })}>
              <MinusIcon aria-hidden="true" /> Gasto
            </Button>
            <Button onClick={() => setDialogo({ tipo: 'ingreso' })}>
              <PlusIcon aria-hidden="true" /> Ingreso
            </Button>
          </>
        }
      />

      <Tabs value={vista} onValueChange={(v) => void navigate({ search: { vista: v === 'dia' ? undefined : (v as Vista) }, replace: true })}>
        <TabsList className="h-11! w-full md:w-auto">
          <TabsTrigger value="dia" className="h-full px-4">
            Día
          </TabsTrigger>
          <TabsTrigger value="historial" className="h-full px-4">
            Historial
          </TabsTrigger>
          <TabsTrigger value="cobrar" className="h-full px-4">
            Por cobrar
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {vista === 'dia' && <VistaDia />}
      {vista === 'historial' && <VistaHistorial />}
      {vista === 'cobrar' && (
        <VistaPorCobrar
          onCobrar={(o) =>
            setDialogo({ tipo: 'ingreso', orden: { id: o.id, numero: o.numero, patente: o.patente, cliente: o.cliente }, total: o.total })
          }
        />
      )}

      <NuevoMovimiento
        open={dialogo !== null}
        onOpenChange={(a) => !a && setDialogo(null)}
        tipoInicial={dialogo?.tipo ?? 'ingreso'}
        orden={dialogo?.orden}
        totalOrden={dialogo?.total}
      />
    </>
  );
}

// ---- Piezas comunes ----

function Dato({ etiqueta, valor, tono, grande }: { etiqueta: string; valor: string; tono?: 'ok' | 'danger' | 'warn'; grande?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border border-sidebar-border bg-card px-4 py-3">
      <span className="text-xs text-muted-foreground">{etiqueta}</span>
      <span
        className={cn(
          'font-heading font-semibold tracking-wide tabular-nums',
          grande ? 'text-2xl' : 'text-lg',
          tono === 'ok' && 'text-ok',
          tono === 'danger' && 'text-danger',
          tono === 'warn' && 'text-warn',
        )}
      >
        {valor}
      </span>
    </div>
  );
}

function Resumen({ r }: { r: ResumenCaja }) {
  const medios = MEDIOS_PAGO.filter((m) => r.porMedio[m].ingresos || r.porMedio[m].gastos);
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        <Dato etiqueta="Ingresos" valor={formatearCLP(r.ingresos)} tono="ok" />
        <Dato etiqueta="Gastos" valor={formatearCLP(r.gastos)} />
        <Dato etiqueta="Neto" valor={`${r.neto < 0 ? '−' : ''}${formatearCLP(Math.abs(r.neto))}`} tono={r.neto < 0 ? 'danger' : undefined} />
      </div>
      {medios.length > 0 && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-muted-foreground">
          {medios.map((m) => {
            const neto = r.porMedio[m].ingresos - r.porMedio[m].gastos;
            return (
              <span key={m}>
                {NOMBRE_MEDIO_PAGO[m]}: <span className="text-silver tabular-nums">{`${neto < 0 ? '−' : ''}${formatearCLP(Math.abs(neto))}`}</span>
              </span>
            );
          })}
        </p>
      )}
    </div>
  );
}

function Vacio({ titulo, texto }: { titulo: string; texto?: string }) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-10 text-center">
      <WalletIcon className="size-8 text-muted-foreground" aria-hidden="true" />
      <h2 className="font-heading text-lg font-semibold tracking-wide">{titulo}</h2>
      {texto && <p className="max-w-sm text-sm text-muted-foreground">{texto}</p>}
    </section>
  );
}

// ---- Día ----

function VistaDia() {
  const hoy = diaChile();
  const { dia = hoy } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { data, isPending, isError, error, isFetching } = useQuery(diaCajaQuery(dia));
  const ir = (d: string) => void navigate({ search: (s) => ({ ...s, dia: d === hoy ? undefined : d }), replace: true });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button size="icon" variant="outline" aria-label="Día anterior" onClick={() => ir(sumarDias(dia, -1))}>
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        <div className="flex min-w-0 flex-1 flex-col items-center">
          <span className="font-heading text-lg font-semibold tracking-wide first-letter:uppercase">{dia === hoy ? 'Hoy' : nombreDia(dia)}</span>
          <label className="relative text-xs text-muted-foreground">
            <span className="sr-only">Elegir día</span>
            <input
              type="date"
              value={dia}
              max={hoy}
              onChange={(e) => e.target.value && ir(e.target.value)}
              className="bg-transparent text-center [color-scheme:dark]"
            />
          </label>
        </div>
        <Button size="icon" variant="outline" aria-label="Día siguiente" disabled={dia >= hoy} onClick={() => ir(sumarDias(dia, 1))}>
          <ChevronRightIcon aria-hidden="true" />
        </Button>
      </div>

      {isPending && <Skeleton className="h-40 w-full rounded-xl" />}
      {isError && <p className="text-sm text-destructive">{mensajeDeError(error)}</p>}
      {data && (
        <div className={cn('flex flex-col gap-4 transition-opacity', isFetching && data.dia !== dia && 'opacity-60')}>
          <Resumen r={data.resumen} />
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            {data.movimientos.length > 0 ? (
              <ListaMovimientos movimientos={data.movimientos} soloHora />
            ) : (
              <Vacio titulo="Sin movimientos este día" texto="Los pagos que registres en las órdenes y los gastos aparecen aquí." />
            )}
            <CierreCaja key={data.dia} d={data} esFuturo={data.dia > hoy} />
          </div>
        </div>
      )}
    </div>
  );
}

function CierreCaja({ d, esFuturo }: { d: DiaCaja; esFuturo: boolean }) {
  const id = useId();
  const cerrar = useCerrarCaja();
  const anular = useAnularCierre();
  const [anulando, setAnulando] = useState(false);
  const [fondo, setFondo] = useState(d.fondoSugerido ? d.fondoSugerido.toLocaleString('es-CL') : '');
  const [contado, setContado] = useState('');
  const [nota, setNota] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});

  const efectivo = d.resumen.porMedio.efectivo;
  const numero = (v: string) => Number(v.replace(/\D/g, '')) || 0;
  const esperado = numero(fondo) + efectivo.ingresos - efectivo.gastos;
  const diferencia = numero(contado) - esperado;
  const c = d.cierre;

  return (
    <section aria-labelledby={`${id}-titulo`} className="flex flex-col gap-4 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id={`${id}-titulo`} className="font-heading text-lg font-semibold tracking-wide">
          Cierre de caja
        </h2>
        {c && (
          <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-ok/15 px-2.5 text-xs font-semibold text-ok">
            <LockIcon className="size-3" aria-hidden="true" /> Cerrada
          </span>
        )}
      </div>

      {c ? (
        <>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Fondo inicial</dt>
            <dd className="text-right tabular-nums">{formatearCLP(c.fondoInicial)}</dd>
            <dt className="text-muted-foreground">+ Ingresos en efectivo</dt>
            <dd className="text-right tabular-nums">{formatearCLP(c.ingresosEfectivo)}</dd>
            <dt className="text-muted-foreground">− Gastos en efectivo</dt>
            <dd className="text-right tabular-nums">{formatearCLP(c.gastosEfectivo)}</dd>
            <dt className="border-t border-sidebar-border pt-1.5 font-medium">Esperado</dt>
            <dd className="border-t border-sidebar-border pt-1.5 text-right font-semibold tabular-nums">{formatearCLP(c.efectivoEsperado)}</dd>
            <dt className="font-medium">Contado</dt>
            <dd className="text-right font-semibold tabular-nums">{formatearCLP(c.efectivoContado)}</dd>
          </dl>
          <Diferencia valor={c.diferencia} />
          {c.nota && <p className="rounded-lg bg-secondary px-3 py-2 text-sm">{c.nota}</p>}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">Cerrada {haceCuanto(c.createdAt)}</span>
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setAnulando(true)}>
              Anular cierre
            </Button>
          </div>
          <AnularDialog
            open={anulando}
            onOpenChange={setAnulando}
            titulo="Anular cierre"
            boton="Anular y reabrir"
            descripcion="El día se reabre para corregir movimientos y volver a cerrarlo. El cierre anulado queda en el historial."
            anular={async (motivo) => {
              await anular.mutateAsync({ id: c.id, motivo });
              toast.success('Cierre anulado: el día quedó abierto');
            }}
          />
        </>
      ) : esFuturo ? (
        <p className="text-sm text-muted-foreground">Este día todavía no llega.</p>
      ) : (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!contado) {
              setErrores({ efectivoContado: 'Escribe cuánto efectivo contaste' });
              return;
            }
            cerrar.mutate(
              { dia: d.dia, fondoInicial: fondo, efectivoContado: contado, nota },
              {
                onSuccess: () => toast.success('Caja cerrada'),
                onError: (err) =>
                  err instanceof ApiError && Object.keys(err.campos).length ? setErrores(err.campos) : toast.error(mensajeDeError(err)),
              },
            );
          }}
        >
          <p className="text-sm text-muted-foreground">Cuenta el efectivo al final del día y compáralo con lo que debería haber.</p>
          <div className="grid grid-cols-2 gap-3">
            <Campo id={`${id}-fondo`} label="Fondo inicial" error={errores.fondoInicial}>
              <Input
                id={`${id}-fondo`}
                inputMode="numeric"
                autoComplete="off"
                value={fondo}
                onChange={(e) => setFondo(formatearMontoInput(e.target.value))}
                placeholder="0"
                className="tabular-nums"
              />
            </Campo>
            <Campo id={`${id}-contado`} label="Efectivo contado" error={errores.efectivoContado}>
              <Input
                id={`${id}-contado`}
                inputMode="numeric"
                autoComplete="off"
                value={contado}
                onChange={(e) => setContado(formatearMontoInput(e.target.value))}
                placeholder="0"
                className="tabular-nums"
              />
            </Campo>
          </div>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">+ Ingresos en efectivo</dt>
            <dd className="text-right tabular-nums">{formatearCLP(efectivo.ingresos)}</dd>
            <dt className="text-muted-foreground">− Gastos en efectivo</dt>
            <dd className="text-right tabular-nums">{formatearCLP(efectivo.gastos)}</dd>
            <dt className="border-t border-sidebar-border pt-1.5 font-medium">Debería haber</dt>
            <dd className="border-t border-sidebar-border pt-1.5 text-right font-semibold tabular-nums">{formatearCLP(esperado)}</dd>
          </dl>
          {contado && <Diferencia valor={diferencia} />}
          <Campo id={`${id}-nota`} label="Nota" opcional error={errores.nota}>
            <Textarea id={`${id}-nota`} value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={500} placeholder="Ej: se sacaron $20.000 para el almuerzo" />
          </Campo>
          <Button type="submit" disabled={cerrar.isPending}>
            {cerrar.isPending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : <LockIcon aria-hidden="true" />}
            Cerrar caja del día
          </Button>
          <p className="text-xs text-muted-foreground">Al cerrar, el día queda bloqueado: no se pueden agregar ni anular movimientos de esa fecha.</p>
        </form>
      )}

      {d.cierresAnulados.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">Cierres anulados ({d.cierresAnulados.length})</summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {d.cierresAnulados.map((x) => (
              <li key={x.id}>
                Contado {formatearCLP(x.efectivoContado)} de {formatearCLP(x.efectivoEsperado)} · anulado {x.anuladoAt ? fechaHora(x.anuladoAt) : ''}:{' '}
                {x.motivoAnulacion}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Diferencia({ valor }: { valor: number }) {
  const texto = valor === 0 ? 'Cuadra justo' : valor > 0 ? `Sobran ${formatearCLP(valor)}` : `Faltan ${formatearCLP(-valor)}`;
  return (
    <p
      role="status"
      className={cn(
        'rounded-lg px-3 py-2 text-center font-heading text-lg font-semibold tracking-wide',
        valor === 0 ? 'bg-ok/15 text-ok' : 'bg-warn/15 text-warn',
      )}
    >
      {texto}
    </p>
  );
}

// ---- Historial ----

function inicioMes(dia: string) {
  return `${dia.slice(0, 7)}-01`;
}

function VistaHistorial() {
  const hoy = diaChile();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const desde = search.desde ?? inicioMes(hoy);
  const hasta = search.hasta ?? hoy;
  const [texto, setTexto] = useState(search.q ?? '');
  const debounced = useDebounced(texto.trim());

  useEffect(() => {
    if (debounced !== (search.q ?? '')) void navigate({ search: (s) => ({ ...s, q: debounced || undefined }), replace: true });
  }, [debounced, search.q, navigate]);

  const filtro: FiltroMovimientos = { desde, hasta, tipo: search.tipo, medio: search.medio, q: search.q, anulados: search.anulados };
  const { data, isPending, isError, error, isFetching } = useQuery(movimientosQuery(filtro));
  const cambiar = (cambios: Partial<z.infer<typeof Route.options.validateSearch>>) =>
    void navigate({ search: (s) => ({ ...s, ...cambios }), replace: true });

  const mesPasado = sumarDias(inicioMes(hoy), -1);
  const presets = [
    { texto: 'Hoy', desde: hoy, hasta: hoy },
    { texto: '7 días', desde: sumarDias(hoy, -6), hasta: hoy },
    { texto: 'Este mes', desde: inicioMes(hoy), hasta: hoy },
    { texto: 'Mes pasado', desde: inicioMes(mesPasado), hasta: mesPasado },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-3 md:p-4">
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Button
              key={p.texto}
              size="sm"
              variant={p.desde === desde && p.hasta === hasta ? 'default' : 'outline'}
              onClick={() => cambiar({ desde: p.desde, hasta: p.hasta })}
            >
              {p.texto}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-[auto_auto_1fr]">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Desde
            <Input type="date" value={desde} max={hasta} onChange={(e) => e.target.value && cambiar({ desde: e.target.value })} className="[color-scheme:dark]" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Hasta
            <Input type="date" value={hasta} min={desde} max={hoy} onChange={(e) => e.target.value && cambiar({ hasta: e.target.value })} className="[color-scheme:dark]" />
          </label>
          <div className="relative col-span-2 self-end md:col-span-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              aria-label="Buscar movimientos"
              placeholder="Concepto, patente, cliente u orden"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className="pl-9"
            />
            {isFetching && !isPending && (
              <LoaderIcon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />
            )}
          </div>
        </div>
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <Opciones<'todos' | TipoMovimiento>
            etiqueta="Tipo"
            opciones={[
              { valor: 'todos', texto: 'Todos' },
              { valor: 'ingreso', texto: 'Ingresos' },
              { valor: 'gasto', texto: 'Gastos' },
            ]}
            valor={search.tipo ?? 'todos'}
            onCambio={(t) => cambiar({ tipo: t === 'todos' ? undefined : t })}
            className="md:w-72"
          />
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Medio</span>
            <select
              value={search.medio ?? ''}
              onChange={(e) => cambiar({ medio: (e.target.value || undefined) as typeof search.medio })}
              className="h-10 rounded-lg border border-input bg-transparent px-2 text-sm [color-scheme:dark]"
            >
              <option value="">Todos</option>
              {MEDIOS_PAGO.map((m) => (
                <option key={m} value={m}>
                  {NOMBRE_MEDIO_PAGO[m]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" checked={!!search.anulados} onChange={(e) => cambiar({ anulados: e.target.checked || undefined })} className="size-4 accent-primary" />
            Mostrar anulados
          </label>
          <Button asChild variant="outline" size="sm" className="md:ml-auto">
            <a href={urlCsv(filtro)} download>
              <DownloadIcon aria-hidden="true" /> Exportar CSV
            </a>
          </Button>
        </div>
      </div>

      {isPending && <Skeleton className="h-40 w-full rounded-xl" />}
      {isError && <p className="text-sm text-destructive">{mensajeDeError(error)}</p>}
      {data && (
        <>
          <Resumen r={data.resumen} />
          {data.movimientos.length > 0 ? (
            <ListaMovimientos movimientos={data.movimientos} />
          ) : (
            <Vacio titulo="Sin movimientos" texto={search.q ? `Nada coincide con “${search.q}” en este período.` : 'No hay movimientos en este período.'} />
          )}
          {data.truncado && (
            <p className="text-center text-xs text-muted-foreground">Se muestran los 500 más recientes. Acota el período o exporta el CSV para verlos todos.</p>
          )}
        </>
      )}
    </div>
  );
}

// ---- Por cobrar ----

function VistaPorCobrar({ onCobrar }: { onCobrar(o: PorCobrar): void }) {
  const { data, isPending, isError, error } = useQuery(porCobrarQuery);

  if (isPending) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (isError) return <p className="text-sm text-destructive">{mensajeDeError(error)}</p>;
  if (data.ordenes.length === 0) return <Vacio titulo="Nada por cobrar" texto="Todas las órdenes con trabajos están pagadas." />;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        <Dato etiqueta="Total por cobrar" valor={formatearCLP(data.total)} tono="warn" grande />
        <Dato etiqueta="Órdenes con saldo" valor={String(data.ordenes.length)} />
      </div>
      <ul className="flex flex-col overflow-hidden rounded-xl border border-sidebar-border bg-card">
        {data.ordenes.map((o) => (
          <li key={o.id} className="flex flex-col gap-3 border-b border-sidebar-border px-4 py-3 last:border-b-0 sm:flex-row sm:items-center">
            <Link to="/ordenes/$ordenId" params={{ ordenId: o.id }} className="flex min-w-0 flex-1 flex-col gap-1.5 hover:opacity-90">
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-heading text-lg font-semibold tracking-wide">{formatearNumeroOrden(o.numero)}</span>
                <Patente valor={o.patente} className="text-base" />
                <span className="truncate text-sm">
                  {o.vehiculo} <span className="text-muted-foreground">· {o.cliente}</span>
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <EstadoBadge estado={o.estado} />
                {o.estado === 'entregado' && o.entregadoAt ? `entregado ${haceCuanto(o.entregadoAt)}` : `recibido ${haceCuanto(o.ingresoAt)}`}
                <span aria-hidden="true">·</span>
                <span>
                  pagado {formatearCLP(o.pagado)} de {formatearCLP(o.total)}
                </span>
              </span>
            </Link>
            <span className="flex items-center justify-between gap-3 sm:justify-end">
              <span className="font-heading text-xl font-semibold text-warn tabular-nums">{formatearCLP(o.saldo)}</span>
              <Button size="sm" onClick={() => onCobrar(o)} aria-label={`Cobrar ${formatearNumeroOrden(o.numero)} (${NOMBRE_ESTADO[o.estado]})`}>
                Cobrar
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
