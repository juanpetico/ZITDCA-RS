import {
  NOMBRE_ESTADO_PRESUPUESTO,
  formatearCLP,
  formatearNumeroOrden,
  formatearNumeroPresupuesto,
  type EstadoPresupuesto,
  type PresupuestoListado,
} from '@zitdcars/shared';
import { Link } from '@tanstack/react-router';
import { ChevronRightIcon } from 'lucide-react';
import { Patente } from '@/components/patente';
import { haceCuanto } from '@/lib/formato';
import { cn } from '@/lib/utils';

export const COLOR_ESTADO_PRESUPUESTO: Record<EstadoPresupuesto, string> = {
  borrador: 'bg-secondary text-silver',
  enviado: 'bg-link/15 text-link',
  aprobado: 'bg-ok/15 text-ok',
  aprobado_parcial: 'bg-warn/15 text-warn',
  rechazado: 'bg-danger/15 text-danger',
};

export function EstadoPresupuestoBadge({ estado, className }: { estado: EstadoPresupuesto; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold whitespace-nowrap',
        COLOR_ESTADO_PRESUPUESTO[estado],
        className,
      )}
    >
      {NOMBRE_ESTADO_PRESUPUESTO[estado]}
    </span>
  );
}

function cuando(p: PresupuestoListado): string {
  if (p.decididoAt) return `respondido ${haceCuanto(p.decididoAt)}`;
  if (p.enviadoAt) return `enviado ${haceCuanto(p.enviadoAt)}`;
  return `creado ${haceCuanto(p.createdAt)}`;
}

export function ListaPresupuestos({ presupuestos, mostrarCliente = true }: { presupuestos: PresupuestoListado[]; mostrarCliente?: boolean }) {
  return (
    <ul className="flex flex-col overflow-hidden rounded-xl border border-sidebar-border bg-card">
      {presupuestos.map((p) => (
        <li key={p.id} className="border-b border-sidebar-border last:border-b-0">
          <Link
            to="/presupuestos/$presupuestoId"
            params={{ presupuestoId: p.id }}
            className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-white/[0.03]"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <span className="font-heading text-lg font-semibold tracking-wide">{formatearNumeroPresupuesto(p.numero)}</span>
                {p.vehiculo && <Patente valor={p.vehiculo.patente} className="text-base" />}
                <span className="truncate text-sm">
                  {p.vehiculo && `${p.vehiculo.marca} ${p.vehiculo.modelo}`}
                  {mostrarCliente && (
                    <span className="text-muted-foreground">
                      {p.vehiculo && ' · '}
                      {p.cliente.nombre}
                    </span>
                  )}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                <EstadoPresupuestoBadge estado={p.estado} />
                <span className="text-xs text-muted-foreground">
                  {p.items} {p.items === 1 ? 'ítem' : 'ítems'} · {cuando(p)}
                  {p.ordenNumero != null && ` · ${formatearNumeroOrden(p.ordenNumero)}`}
                </span>
              </span>
            </span>
            {p.estado === 'aprobado_parcial' ? (
              <span className="flex flex-col items-end">
                <span className="text-sm font-semibold tabular-nums text-ok">{formatearCLP(p.totalAprobado)}</span>
                <span className="text-xs text-muted-foreground tabular-nums">de {formatearCLP(p.total)}</span>
              </span>
            ) : (
              <span className={cn('text-sm font-semibold tabular-nums', p.estado === 'rechazado' && 'text-muted-foreground line-through')}>
                {formatearCLP(p.total)}
              </span>
            )}
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
