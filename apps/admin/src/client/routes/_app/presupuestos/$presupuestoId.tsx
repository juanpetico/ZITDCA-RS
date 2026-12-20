import {
  NOMBRE_ESTADO_PRESUPUESTO,
  NOMBRE_MEDIO,
  PRESUPUESTO_ABIERTO,
  formatearCLP,
  formatearNumeroOrden,
  formatearNumeroPresupuesto,
  formatearTelefono,
  linkWhatsApp,
  type PresupuestoDetalle,
} from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  Building2Icon,
  ClipboardCheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  ImageIcon,
  LinkIcon,
  Loader2Icon,
  MessageCircleIcon,
  SendIcon,
  Trash2Icon,
  UserRoundIcon,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { FichaCargando, FichaError } from '@/components/estado-carga';
import { EditorItems } from '@/components/ordenes/items-orden';
import { Patente } from '@/components/patente';
import { EstadoPresupuestoBadge } from '@/components/presupuestos/lista-presupuestos';
import { RegistrarDecision } from '@/components/presupuestos/registrar-decision';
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
import { Textarea } from '@/components/ui/textarea';
import { mensajeDeError } from '@/lib/api';
import { fechaHora } from '@/lib/formato';
import {
  mensajePresupuesto,
  presupuestoQuery,
  urlPublica,
  urlRespaldo,
  useAnularEnlace,
  useBorrarPresupuesto,
  useCambiarNotas,
  useGenerarEnlace,
  useGuardarItemPresupuesto,
  useQuitarItemPresupuesto,
} from '@/lib/presupuestos';

export const Route = createFileRoute('/_app/presupuestos/$presupuestoId')({
  loader: ({ context, params }) => context.queryClient.prefetchQuery(presupuestoQuery(params.presupuestoId)),
  component: DetallePresupuesto,
});

function DetallePresupuesto() {
  const { presupuestoId } = Route.useParams();
  const { data, isPending, isError, error } = useQuery(presupuestoQuery(presupuestoId));
  if (isPending) return <FichaCargando />;
  if (isError) return <FichaError error={error} volverA="/presupuestos" textoVolver="Volver a presupuestos" />;
  return <Presupuesto p={data} />;
}

function Presupuesto({ p }: { p: PresupuestoDetalle }) {
  const abierto = PRESUPUESTO_ABIERTO.includes(p.estado);
  const [registrar, setRegistrar] = useState(false);
  const [borrar, setBorrar] = useState(false);
  const borrarP = useBorrarPresupuesto();
  const navigate = useNavigate();
  const guardar = useGuardarItemPresupuesto(p.id);
  const quitar = useQuitarItemPresupuesto(p.id);
  const IconoCliente = p.cliente.tipo === 'empresa' ? Building2Icon : UserRoundIcon;

  return (
    <>
      <header className="flex flex-col gap-4">
        {p.ordenId ? (
          <Link to="/ordenes/$ordenId" params={{ ordenId: p.ordenId }} className="text-[13px] text-link hover:underline">
            ← Orden {formatearNumeroOrden(p.ordenNumero ?? 0)}
          </Link>
        ) : (
          <Link to="/presupuestos" className="text-[13px] text-link hover:underline">
            ← Presupuestos
          </Link>
        )}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-3xl font-bold tracking-wide md:text-4xl">Presupuesto {formatearNumeroPresupuesto(p.numero)}</h1>
            <EstadoPresupuestoBadge estado={p.estado} />
          </div>
          {p.vehiculo && (
            <Link to="/vehiculos/$vehiculoId" params={{ vehiculoId: p.vehiculo.id }} className="flex flex-wrap items-baseline gap-x-3 hover:text-link">
              <Patente valor={p.vehiculo.patente} className="text-xl" />
              <span className="text-silver">
                {p.vehiculo.marca} {p.vehiculo.modelo}
                {p.vehiculo.anio && ` ${p.vehiculo.anio}`}
              </span>
            </Link>
          )}
          <Link
            to="/clientes/$clienteId"
            params={{ clienteId: p.cliente.id }}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
          >
            <IconoCliente className="size-4" aria-hidden="true" />
            {p.cliente.nombre} · {formatearTelefono(p.cliente.telefono)}
          </Link>
        </div>
      </header>

      {abierto && (
        <section aria-label="Acciones del presupuesto" className="flex flex-wrap items-center gap-2 rounded-xl border border-sidebar-border bg-card p-3">
          <Button variant="outline" onClick={() => setRegistrar(true)} disabled={p.items === 0}>
            <ClipboardCheckIcon aria-hidden="true" /> Registrar respuesta
          </Button>
          {p.estado === 'borrador' && (
            <Button variant="ghost" className="ml-auto text-muted-foreground hover:text-destructive" onClick={() => setBorrar(true)}>
              <Trash2Icon aria-hidden="true" /> Borrar borrador
            </Button>
          )}
        </section>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-6">
          <EditorItems
            titulo="Detalle"
            items={p.itemsDetalle}
            total={p.total}
            guardar={guardar}
            quitar={quitar}
            editable={abierto}
            vacio="Agrega la mano de obra y los repuestos. El cliente podrá aprobarlos todos o solo algunos."
            pie={
              p.estado === 'aprobado_parcial' && (
                <div className="flex justify-between font-semibold text-ok">
                  <dt>Aprobado</dt>
                  <dd className="tabular-nums">{formatearCLP(p.totalAprobado)}</dd>
                </div>
              )
            }
          />
          <Condiciones p={p} editable={abierto} />
        </div>
        <div className="flex flex-col gap-6">
          {abierto && <Enviar p={p} />}
          <Respuestas p={p} />
        </div>
      </div>

      <RegistrarDecision p={p} open={registrar} onOpenChange={setRegistrar} />
      <AlertDialog open={borrar} onOpenChange={setBorrar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar el borrador {formatearNumeroPresupuesto(p.numero)}?</AlertDialogTitle>
            <AlertDialogDescription>Se borra con sus ítems. Como nunca se envió, el cliente no lo vio.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() =>
                borrarP.mutate(p, {
                  onSuccess: () => {
                    toast.success('Borrador borrado');
                    void navigate(p.ordenId ? { to: '/ordenes/$ordenId', params: { ordenId: p.ordenId } } : { to: '/presupuestos' });
                  },
                  onError: (e) => toast.error(mensajeDeError(e)),
                })
              }
            >
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/**
 * Link para el cliente. El token solo se conoce al generarlo (en la base queda su hash):
 * se muestra mientras la pantalla siga abierta; para reenviarlo después se genera otro.
 */
function Enviar({ p }: { p: PresupuestoDetalle }) {
  const generar = useGenerarEnlace(p.id);
  const anular = useAnularEnlace(p.id);
  const [url, setUrl] = useState<string | null>(null);
  const vigente = p.linkExpiraAt != null;

  function crear() {
    generar.mutate(undefined, {
      onSuccess: ({ token }) => setUrl(urlPublica(token)),
      onError: (e) => toast.error(mensajeDeError(e)),
    });
  }

  async function copiar() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copiado');
    } catch {
      toast.error('No se pudo copiar. Mantén presionado el link para copiarlo.');
    }
  }

  return (
    <section aria-labelledby="enviar" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <h2 id="enviar" className="font-heading text-lg font-semibold tracking-wide">
        Enviar al cliente
      </h2>
      {url ? (
        <>
          <p className="text-sm text-muted-foreground">Listo. Ábrelo en WhatsApp con el mensaje escrito, o copia el link.</p>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 truncate rounded-lg bg-secondary px-3 py-2 font-mono text-xs text-link hover:underline"
          >
            <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{url}</span>
          </a>
          <div className="flex flex-wrap gap-2">
            <Button asChild className="bg-whatsapp text-black hover:bg-whatsapp/90">
              <a href={linkWhatsApp(p.cliente.telefono, mensajePresupuesto(p, url))} target="_blank" rel="noopener noreferrer">
                <MessageCircleIcon aria-hidden="true" /> Abrir WhatsApp
              </a>
            </Button>
            <Button variant="outline" onClick={() => void copiar()}>
              <CopyIcon aria-hidden="true" /> Copiar link
            </Button>
          </div>
        </>
      ) : vigente ? (
        <>
          <p className="text-sm text-silver">
            <LinkIcon className="mr-1.5 inline size-4 text-link" aria-hidden="true" />
            Enviado {p.enviadoAt && fechaHora(p.enviadoAt)}. El link vence el {fechaHora(p.linkExpiraAt!)}.
          </p>
          <p className="text-xs text-muted-foreground">Por seguridad el link no se guarda. Para reenviarlo se genera uno nuevo y el anterior deja de funcionar.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={crear} disabled={generar.isPending}>
              {generar.isPending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : <SendIcon aria-hidden="true" />}
              Generar link nuevo
            </Button>
            <Button
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
              disabled={anular.isPending}
              onClick={() => anular.mutate(undefined, { onSuccess: () => toast.success('Link anulado'), onError: (e) => toast.error(mensajeDeError(e)) })}
            >
              Anular link
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            El cliente recibe un link por WhatsApp para ver el detalle y aprobar todo o una parte. Vence en 15 días.
          </p>
          <Button onClick={crear} disabled={generar.isPending || p.items === 0} className="self-start">
            {generar.isPending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : <SendIcon aria-hidden="true" />}
            {p.items === 0 ? 'Agrega ítems para enviar' : 'Generar link para WhatsApp'}
          </Button>
        </>
      )}
    </section>
  );
}

/** Texto que ve el cliente bajo el detalle. Se guarda solo al salir del campo. */
function Condiciones({ p, editable }: { p: PresupuestoDetalle; editable: boolean }) {
  const id = useId();
  const cambiar = useCambiarNotas(p.id);
  const [texto, setTexto] = useState(p.notas ?? '');
  useEffect(() => setTexto(p.notas ?? ''), [p.notas]);
  const sucio = texto.trim() !== (p.notas ?? '');

  if (!editable) {
    if (!p.notas) return null;
    return (
      <section className="flex flex-col gap-2 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
        <h2 className="font-heading text-lg font-semibold tracking-wide">Condiciones</h2>
        <p className="text-sm whitespace-pre-line text-silver">{p.notas}</p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <div className="flex items-center justify-between">
        <label htmlFor={`${id}-notas`} className="font-heading text-lg font-semibold tracking-wide">
          Condiciones
        </label>
        <span className="text-xs text-muted-foreground" role="status">
          {cambiar.isPending ? 'Guardando…' : sucio ? 'Sin guardar' : cambiar.isSuccess ? 'Guardado' : 'Las ve el cliente'}
        </span>
      </div>
      <Textarea
        id={`${id}-notas`}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={() => sucio && cambiar.mutate(texto, { onError: (e) => toast.error(mensajeDeError(e)) })}
        rows={3}
        maxLength={2000}
        placeholder="Ej: Valores válidos por 15 días. Garantía de 3 meses en mano de obra."
      />
    </section>
  );
}

function Respuestas({ p }: { p: PresupuestoDetalle }) {
  return (
    <section aria-labelledby="respuestas" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <h2 id="respuestas" className="font-heading text-lg font-semibold tracking-wide">
        Respuesta del cliente
      </h2>
      {p.aprobaciones.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {p.estado === 'enviado' ? 'Esperando respuesta. Si responde por el link, aparece aquí sola.' : 'Todavía no se envía.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {p.aprobaciones.map((a) => (
            <li key={a.id} className="flex flex-col gap-1.5 rounded-lg bg-secondary p-3">
              <div className="flex flex-wrap items-center gap-2">
                <EstadoPresupuestoBadge estado={a.decision} />
                <span className="text-xs text-muted-foreground">
                  {a.medio === 'link' ? 'Por el link' : NOMBRE_MEDIO[a.medio]} · {fechaHora(a.fecha)}
                </span>
              </div>
              {a.decision !== 'rechazado' && (
                <p className="text-sm">
                  {NOMBRE_ESTADO_PRESUPUESTO[a.decision]} por <strong className="tabular-nums">{formatearCLP(p.totalAprobado)}</strong>
                  {p.ordenNumero != null && ` · pasó a la orden ${formatearNumeroOrden(p.ordenNumero)}`}
                </p>
              )}
              {a.nota && <p className="text-sm whitespace-pre-line text-silver">{a.nota}</p>}
              {a.tieneRespaldo && (
                <a
                  href={urlRespaldo(p.id, a.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-sm text-link hover:underline"
                >
                  <ImageIcon className="size-4" aria-hidden="true" /> Ver respaldo
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
