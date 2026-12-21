import { formatearCLP, type OrdenDetalle, type TipoMovimiento } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { BanknoteIcon, PackageIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cuentaOrdenQuery } from '@/lib/caja';
import { cn } from '@/lib/utils';
import { ListaMovimientos } from './lista-movimientos';
import { NuevoMovimiento, type OrdenElegida } from './nuevo-movimiento';

/** Cuenta de la orden: total, pagado y saldo, con sus pagos, abonos y gastos de repuestos. */
export function PagosOrden({ orden }: { orden: OrdenDetalle }) {
  const { data: cuenta, isPending } = useQuery(cuentaOrdenQuery(orden.id));
  const [dialogo, setDialogo] = useState<TipoMovimiento | null>(null);
  const elegida = useMemo<OrdenElegida>(
    () => ({ id: orden.id, numero: orden.numero, patente: orden.vehiculo.patente, cliente: orden.cliente.nombre }),
    [orden.id, orden.numero, orden.vehiculo.patente, orden.cliente.nombre],
  );

  // El total sale de la orden (siempre al día con sus ítems); lo pagado, de la cuenta.
  const pagado = cuenta?.pagado ?? 0;
  const saldo = orden.total - pagado;
  const cancelada = orden.estado === 'cancelada';
  const movimientos = cuenta?.movimientos ?? [];

  return (
    <section aria-labelledby="pagos-orden" className="flex flex-col gap-4 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="pagos-orden" className="font-heading text-lg font-semibold tracking-wide">
          Pagos
        </h2>
        {!cancelada && (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setDialogo('gasto')}>
              <PackageIcon aria-hidden="true" /> Cargar gasto
            </Button>
            <Button size="sm" variant={saldo > 0 ? 'default' : 'outline'} onClick={() => setDialogo('ingreso')}>
              <BanknoteIcon aria-hidden="true" /> Registrar pago
            </Button>
          </div>
        )}
      </div>

      {isPending ? (
        <Skeleton className="h-16 w-full rounded-lg" />
      ) : (
        <dl className="grid grid-cols-3 gap-2 rounded-lg bg-secondary p-3 text-center">
          <div>
            <dt className="text-xs text-muted-foreground">Total</dt>
            <dd className="font-semibold tabular-nums">{formatearCLP(orden.total)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Pagado</dt>
            <dd className="font-semibold tabular-nums">{formatearCLP(pagado)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{saldo < 0 ? 'A favor' : 'Saldo'}</dt>
            <dd className={cn('font-heading text-lg font-semibold tabular-nums', saldo > 0 ? 'text-warn' : 'text-ok')}>
              {saldo === 0 && orden.total > 0 ? 'Pagado' : formatearCLP(Math.abs(saldo))}
            </dd>
          </div>
        </dl>
      )}

      {movimientos.length > 0 ? (
        <>
          <ListaMovimientos movimientos={movimientos} mostrarOrden={false} />
          {cuenta && cuenta.gastos > 0 && (
            <p className="text-right text-xs text-muted-foreground">Gastado en repuestos para esta orden: {formatearCLP(cuenta.gastos)}</p>
          )}
        </>
      ) : (
        !isPending && (
          <p className="text-sm text-muted-foreground">
            {cancelada ? 'Orden cancelada, sin pagos.' : 'Sin pagos todavía. Registra abonos o el pago total; los repuestos comprados para este auto se cargan como gasto.'}
          </p>
        )
      )}

      <NuevoMovimiento
        open={dialogo !== null}
        onOpenChange={(a) => !a && setDialogo(null)}
        tipoInicial={dialogo ?? 'ingreso'}
        orden={elegida}
        totalOrden={orden.total}
      />
    </section>
  );
}
