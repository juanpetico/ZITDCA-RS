import { NOMBRE_CATEGORIA, NOMBRE_MEDIO_PAGO, formatearCLP, formatearNumeroOrden, type Movimiento } from '@zitdcars/shared';
import { Link } from '@tanstack/react-router';
import { ArrowDownLeftIcon, ArrowUpRightIcon, BanIcon, LockIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Patente } from '@/components/patente';
import { Button } from '@/components/ui/button';
import { useAnularMovimiento } from '@/lib/caja';
import { fechaHora, hora } from '@/lib/formato';
import { cn } from '@/lib/utils';
import { AnularDialog } from './anular-dialog';

/**
 * Movimientos de caja. `soloHora` cuando todos son del mismo día; `mostrarOrden` = false dentro
 * de la ficha de la orden. Los de un día cerrado no muestran el botón de anular.
 */
export function ListaMovimientos({
  movimientos,
  soloHora = false,
  mostrarOrden = true,
}: {
  movimientos: Movimiento[];
  soloHora?: boolean;
  mostrarOrden?: boolean;
}) {
  const anular = useAnularMovimiento();
  const [aAnular, setAAnular] = useState<Movimiento | null>(null);

  return (
    <>
      <ul className="flex flex-col overflow-hidden rounded-xl border border-sidebar-border bg-card">
        {movimientos.map((m) => {
          const ingreso = m.tipo === 'ingreso';
          const Icono = ingreso ? ArrowDownLeftIcon : ArrowUpRightIcon;
          return (
            <li key={m.id} className={cn('flex items-start gap-3 border-b border-sidebar-border px-4 py-3 last:border-b-0', m.anulado && 'opacity-60')}>
              <span
                aria-hidden="true"
                className={cn(
                  'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full',
                  m.anulado ? 'bg-secondary text-muted-foreground' : ingreso ? 'bg-ok/15 text-ok' : 'bg-danger/15 text-danger',
                )}
              >
                {m.anulado ? <BanIcon className="size-4" /> : <Icono className="size-4" />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className={cn('font-medium', m.anulado && 'line-through')}>{m.concepto ?? NOMBRE_CATEGORIA[m.categoria]}</span>
                  {m.concepto && <span className="text-xs text-muted-foreground">{NOMBRE_CATEGORIA[m.categoria]}</span>}
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span>{soloHora ? hora(m.fecha) : fechaHora(m.fecha)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{NOMBRE_MEDIO_PAGO[m.medio]}</span>
                  {mostrarOrden && m.orden && (
                    <>
                      <span aria-hidden="true">·</span>
                      <Link
                        to="/ordenes/$ordenId"
                        params={{ ordenId: m.orden.id }}
                        className="inline-flex min-w-0 items-center gap-1.5 text-silver underline-offset-2 hover:underline"
                      >
                        <span className="whitespace-nowrap">{formatearNumeroOrden(m.orden.numero)}</span>
                        <Patente valor={m.orden.patente} className="text-xs" />
                        <span className="max-w-40 truncate">{m.orden.cliente}</span>
                      </Link>
                    </>
                  )}
                </span>
                {m.anulado && (
                  <span className="text-xs text-danger">
                    Anulado{m.anuladoAt ? ` ${fechaHora(m.anuladoAt)}` : ''}: {m.motivoAnulacion}
                  </span>
                )}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className={cn('font-semibold tabular-nums', m.anulado ? 'line-through' : ingreso ? 'text-ok' : 'text-foreground')}>
                  {ingreso ? '+' : '−'}
                  {formatearCLP(m.monto)}
                </span>
                {!m.anulado && m.diaCerrado && (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="La caja de ese día está cerrada">
                    <LockIcon className="size-3" aria-hidden="true" /> Cerrado
                  </span>
                )}
                {!m.anulado && !m.diaCerrado && (
                  <Button size="xs" variant="ghost" className="text-muted-foreground" onClick={() => setAAnular(m)}>
                    Anular
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <AnularDialog
        open={aAnular !== null}
        onOpenChange={(a) => !a && setAAnular(null)}
        titulo={aAnular?.tipo === 'gasto' ? 'Anular gasto' : 'Anular ingreso'}
        descripcion={
          aAnular && (
            <>
              {aAnular.concepto ?? NOMBRE_CATEGORIA[aAnular.categoria]} por {formatearCLP(aAnular.monto)}. Queda en el historial como anulado
              {aAnular.orden ? ' y la orden vuelve a tener ese saldo pendiente' : ''}.
            </>
          )
        }
        anular={async (motivo) => {
          await anular.mutateAsync({ id: aAnular!.id, motivo });
          toast.success('Movimiento anulado');
        }}
      />
    </>
  );
}
