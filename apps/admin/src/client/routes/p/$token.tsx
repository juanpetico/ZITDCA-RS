import { NOMBRE_TIPO_ITEM, formatearCLP, formatearNumeroPresupuesto, linkWhatsApp, type Decision, type PresupuestoPublico } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { CheckCircle2Icon, CheckIcon, Loader2Icon, MessageCircleIcon, XCircleIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Marca } from '@/components/marca';
import { IconoTipoItem } from '@/components/ordenes/icono-tipo-item';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { mensajeDeError } from '@/lib/api';
import { presupuestoPublicoQuery, useDecidirPublico } from '@/lib/presupuestos';
import { cn } from '@/lib/utils';

/**
 * Lo que abre el cliente desde WhatsApp: /p/<token>. Sin sesión ni menú del admin.
 * Puede aprobar todo, elegir qué aprobar o rechazar. Responde una sola vez.
 */
export const Route = createFileRoute('/p/$token')({
  head: () => ({ meta: [{ title: "Presupuesto · ZIT'DCA RS" }] }),
  component: PaginaPresupuesto,
});

const fecha = (iso: string) =>
  new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago' }).format(new Date(iso));

function PaginaPresupuesto() {
  const { token } = Route.useParams();
  const { data, isPending, isError, error } = useQuery(presupuestoPublicoQuery(token));

  useEffect(() => {
    document.title = data ? `Presupuesto ${formatearNumeroPresupuesto(data.numero)} · ZIT'DCA RS` : "Presupuesto · ZIT'DCA RS";
  }, [data]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 px-4 py-6 sm:py-10">
      <Marca subtitulo="Taller mecánico" />
      {isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Cargando presupuesto">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      )}
      {isError && (
        <section className="flex flex-col items-center gap-3 rounded-2xl border border-sidebar-border bg-card px-6 py-10 text-center">
          <XCircleIcon className="size-10 text-muted-foreground" aria-hidden="true" />
          <h1 className="font-heading text-2xl font-bold tracking-wide">No pudimos abrir el presupuesto</h1>
          <p className="text-sm text-muted-foreground">{mensajeDeError(error)}</p>
        </section>
      )}
      {data && <Presupuesto token={token} p={data} />}
    </main>
  );
}

function Presupuesto({ token, p }: { token: string; p: PresupuestoPublico }) {
  const abierto = p.estado === 'borrador' || p.estado === 'enviado';
  const [elegidos, setElegidos] = useState<Set<string>>(() => new Set(p.items.map((i) => i.id)));
  const [confirmar, setConfirmar] = useState<Decision | null>(null);
  const decidir = useDecidirPublico(token);
  const totalElegido = Math.round(p.items.filter((i) => elegidos.has(i.id)).reduce((s, i) => s + i.cantidad * i.precioUnitario, 0));
  const todos = elegidos.size === p.items.length;
  const resultado = useRef<HTMLDivElement>(null);

  function alternar(id: string) {
    setElegidos((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });
  }

  function enviar(decision: Decision) {
    decidir.mutate(
      { decision, itemsAprobados: decision === 'aprobado_parcial' ? [...elegidos] : [] },
      {
        onSuccess: () => {
          setConfirmar(null);
          // El resultado aparece arriba; el cliente está al fondo, junto a los botones.
          requestAnimationFrame(() => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            resultado.current?.focus({ preventScroll: true });
          });
        },
      },
    );
  }

  const decisionPorAprobar: Decision = todos ? 'aprobado' : 'aprobado_parcial';

  return (
    <>
      <section className="flex flex-col gap-3 rounded-2xl border border-sidebar-border bg-card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="font-heading text-3xl font-bold tracking-wide">Presupuesto {formatearNumeroPresupuesto(p.numero)}</h1>
          <span className="text-sm text-muted-foreground">{fecha(p.fecha)}</span>
        </div>
        <p className="text-sm text-silver">
          Hola{p.clienteNombre && ` ${p.clienteNombre}`}, este es el detalle del trabajo
          {p.vehiculo && (
            <>
              {' '}
              para tu{' '}
              <strong className="font-semibold text-foreground">
                {p.vehiculo.marca} {p.vehiculo.modelo}
                {p.vehiculo.anio && ` ${p.vehiculo.anio}`}
              </strong>{' '}
              (<span className="font-mono tracking-wider">{p.vehiculo.patente}</span>)
            </>
          )}
          .{abierto && ' Puedes aprobarlo completo o elegir qué partes hacer.'}
        </p>
      </section>

      <div ref={resultado} tabIndex={-1} className="outline-none">
        {!abierto && <Resultado p={p} />}
      </div>

      <section aria-labelledby="detalle" className="flex flex-col gap-3 rounded-2xl border border-sidebar-border bg-card p-5">
        <h2 id="detalle" className="font-heading text-lg font-semibold tracking-wide">
          Detalle
        </h2>
        <ul className="flex flex-col divide-y divide-sidebar-border">
          {p.items.map((i) => {
            const marcado = abierto ? elegidos.has(i.id) : i.aprobado === true;
            const contenido = (
              <>
                {abierto ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex size-6 shrink-0 items-center justify-center rounded-md border-2 transition-colors',
                      marcado ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
                    )}
                  >
                    {marcado && <CheckIcon className="size-4" />}
                  </span>
                ) : (
                  <IconoTipoItem tipo={i.tipo} />
                )}
                <span className="flex min-w-0 flex-1 flex-col text-left">
                  <span className={cn('text-[15px]', !marcado && 'text-muted-foreground', !abierto && !marcado && 'line-through')}>
                    {i.descripcion}
                  </span>
                  <span className="text-[13px] text-muted-foreground tabular-nums">
                    {NOMBRE_TIPO_ITEM[i.tipo]}
                    {i.cantidad !== 1 && ` · ${i.cantidad.toLocaleString('es-CL')} × ${formatearCLP(i.precioUnitario)}`}
                  </span>
                </span>
                <span className={cn('text-[15px] font-semibold tabular-nums', !marcado && 'text-muted-foreground')}>
                  {formatearCLP(Math.round(i.cantidad * i.precioUnitario))}
                </span>
              </>
            );
            return (
              <li key={i.id}>
                {abierto ? (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={marcado}
                    onClick={() => alternar(i.id)}
                    className="flex min-h-14 w-full items-center gap-3 py-3"
                  >
                    {contenido}
                  </button>
                ) : (
                  <div className="flex min-h-12 items-center gap-3 py-3">{contenido}</div>
                )}
              </li>
            );
          })}
        </ul>
        <dl className="flex flex-col gap-1 border-t border-sidebar-border pt-3">
          {abierto && !todos && (
            <div className="flex justify-between text-sm text-muted-foreground">
              <dt>Total del presupuesto</dt>
              <dd className="tabular-nums">{formatearCLP(p.total)}</dd>
            </div>
          )}
          <div className="flex items-baseline justify-between font-semibold">
            <dt>{abierto ? (todos ? 'Total' : 'Lo que apruebas') : p.estado === 'rechazado' ? 'Total' : 'Total aprobado'}</dt>
            <dd className="font-heading text-2xl tracking-wide tabular-nums">
              {formatearCLP(
                abierto ? totalElegido : p.estado === 'rechazado' ? p.total : Math.round(p.items.filter((i) => i.aprobado).reduce((s, i) => s + i.cantidad * i.precioUnitario, 0)),
              )}
            </dd>
          </div>
        </dl>
      </section>

      {p.notas && (
        <section className="flex flex-col gap-2 rounded-2xl border border-sidebar-border bg-card p-5">
          <h2 className="font-heading text-lg font-semibold tracking-wide">Condiciones</h2>
          <p className="text-sm whitespace-pre-line text-silver">{p.notas}</p>
        </section>
      )}

      {abierto && (
        <section aria-label="Responder" className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-sidebar-border bg-background/95 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Button size="lg" onClick={() => setConfirmar(decisionPorAprobar)} disabled={elegidos.size === 0}>
              <CheckIcon aria-hidden="true" />
              {elegidos.size === 0 ? 'Elige qué aprobar' : todos ? 'Aprobar presupuesto' : `Aprobar ${elegidos.size} de ${p.items.length}`}
            </Button>
            <Button size="lg" variant="outline" onClick={() => setConfirmar('rechazado')}>
              Rechazar
            </Button>
          </div>
          <p className="text-center text-xs text-muted-foreground">Este link vence el {fecha(p.expiraAt)}.</p>
        </section>
      )}

      <ConfirmarDecision
        p={p}
        decision={confirmar}
        elegidos={elegidos}
        total={totalElegido}
        enviando={decidir.isPending}
        error={decidir.isError ? mensajeDeError(decidir.error) : null}
        onConfirmar={() => confirmar && enviar(confirmar)}
        onCerrar={() => {
          setConfirmar(null);
          decidir.reset();
        }}
      />

      <a
        href={linkWhatsApp(p.taller.whatsapp, `Hola, tengo una consulta sobre el presupuesto ${formatearNumeroPresupuesto(p.numero)}.`)}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center gap-2 text-sm text-link hover:underline"
      >
        <MessageCircleIcon className="size-4 text-whatsapp" aria-hidden="true" /> ¿Dudas? Escríbenos por WhatsApp
      </a>
    </>
  );
}

/** Confirmación antes de responder: muestra exactamente qué se aprueba y por cuánto. */
function ConfirmarDecision({
  p,
  decision,
  elegidos,
  total,
  enviando,
  error,
  onConfirmar,
  onCerrar,
}: {
  p: PresupuestoPublico;
  decision: Decision | null;
  elegidos: Set<string>;
  total: number;
  enviando: boolean;
  error: string | null;
  onConfirmar(): void;
  onCerrar(): void;
}) {
  // Se conserva la última decisión mientras se cierra, para que el contenido no cambie en la animación.
  const [ultima, setUltima] = useState<Decision>('aprobado');
  useEffect(() => {
    if (decision) setUltima(decision);
  }, [decision]);
  const d = decision ?? ultima;
  const rechazo = d === 'rechazado';
  const aprobados = d === 'aprobado' ? p.items : p.items.filter((i) => elegidos.has(i.id));
  const fuera = d === 'aprobado_parcial' ? p.items.filter((i) => !elegidos.has(i.id)) : [];
  const monto = d === 'aprobado' ? p.total : total;
  const subtotal = (i: PresupuestoPublico['items'][number]) => formatearCLP(Math.round(i.cantidad * i.precioUnitario));

  return (
    <AlertDialog open={decision !== null} onOpenChange={(a) => !a && !enviando && onCerrar()}>
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogMedia className={rechazo ? 'bg-destructive/10 text-destructive' : 'bg-ok/15 text-ok'}>
            {rechazo ? <XCircleIcon /> : <CheckCircle2Icon />}
          </AlertDialogMedia>
          <AlertDialogTitle className="text-lg">
            {rechazo
              ? '¿Rechazar el presupuesto?'
              : d === 'aprobado'
                ? '¿Aprobar el presupuesto completo?'
                : `¿Aprobar ${aprobados.length} de ${p.items.length} ítems?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {rechazo
              ? 'El taller recibirá tu respuesta y no hará el trabajo. Si cambias de opinión, escríbenos.'
              : 'Revisa lo que apruebas. El taller recibirá tu respuesta y comenzará el trabajo.'}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {!rechazo && (
          <div className="flex flex-col gap-2 rounded-lg bg-secondary p-3 text-sm">
            <ul className="flex flex-col gap-1.5">
              {aprobados.map((i) => (
                <li key={i.id} className="flex items-start gap-2">
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden="true" />
                  <span className="flex-1">{i.descripcion}</span>
                  <span className="tabular-nums">{subtotal(i)}</span>
                </li>
              ))}
            </ul>
            {fuera.length > 0 && (
              <div className="flex flex-col gap-1.5 border-t border-border pt-2 text-muted-foreground">
                <span className="text-xs font-medium">No se hará:</span>
                <ul className="flex flex-col gap-1.5">
                  {fuera.map((i) => (
                    <li key={i.id} className="flex items-start gap-2">
                      <XCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <span className="flex-1 line-through">{i.descripcion}</span>
                      <span className="tabular-nums line-through">{subtotal(i)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-border pt-2 font-semibold">
              <span>Total a aprobar</span>
              <span className="font-heading text-2xl tracking-wide tabular-nums">{formatearCLP(monto)}</span>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel size="lg" disabled={enviando}>
            Volver
          </AlertDialogCancel>
          <Button size="lg" variant={rechazo ? 'destructive' : 'default'} onClick={onConfirmar} disabled={enviando}>
            {enviando && <Loader2Icon className="animate-spin" aria-hidden="true" />}
            {rechazo ? 'Sí, rechazar' : `Aprobar ${formatearCLP(monto)}`}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Resultado({ p }: { p: PresupuestoPublico }) {
  const rechazado = p.estado === 'rechazado';
  return (
    <section
      role="status"
      className={cn(
        'flex items-start gap-3 rounded-2xl border p-5',
        rechazado ? 'border-border bg-card' : 'border-ok/40 bg-ok/10',
      )}
    >
      {rechazado ? (
        <XCircleIcon className="mt-0.5 size-6 shrink-0 text-muted-foreground" aria-hidden="true" />
      ) : (
        <CheckCircle2Icon className="mt-0.5 size-6 shrink-0 text-ok" aria-hidden="true" />
      )}
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-xl font-semibold tracking-wide">
          {rechazado ? 'Presupuesto rechazado' : p.estado === 'aprobado' ? '¡Presupuesto aprobado!' : '¡Aprobaste una parte!'}
        </h2>
        <p className="text-sm text-silver">
          {rechazado
            ? 'Registramos tu respuesta. Si cambias de opinión, escríbenos.'
            : 'Gracias. Ya avisamos al taller y comenzamos con el trabajo. Te escribiremos cuando esté listo.'}
          {p.decididoAt && ` (${fecha(p.decididoAt)})`}
        </p>
      </div>
    </section>
  );
}
