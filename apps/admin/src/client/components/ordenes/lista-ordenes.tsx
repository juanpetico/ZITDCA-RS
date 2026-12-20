import { formatearCLP, formatearNumeroOrden, type OrdenListado } from '@zitdcars/shared';
import { Link } from '@tanstack/react-router';
import { ChevronRightIcon } from 'lucide-react';
import { Patente } from '@/components/patente';
import { haceCuanto } from '@/lib/formato';
import { ChipElevador, EstadoBadge, FaltaRepuesto } from './estado-orden';

/** Lista de órdenes (listado principal e historial de un vehículo o cliente). */
export function ListaOrdenes({ ordenes, mostrarCliente = true }: { ordenes: OrdenListado[]; mostrarCliente?: boolean }) {
  return (
    <ul className="flex flex-col overflow-hidden rounded-xl border border-sidebar-border bg-card">
      {ordenes.map((o) => (
        <li key={o.id} className="border-b border-sidebar-border last:border-b-0">
          <Link
            to="/ordenes/$ordenId"
            params={{ ordenId: o.id }}
            className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-white/[0.03]"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <Patente valor={o.vehiculo.patente} className="text-lg" />
                <span className="truncate text-sm">
                  {o.vehiculo.marca} {o.vehiculo.modelo}
                  {mostrarCliente && <span className="text-muted-foreground"> · {o.cliente.nombre}</span>}
                </span>
              </span>
              <span className="line-clamp-1 text-[13px] text-muted-foreground">{o.motivoCliente}</span>
              <span className="flex flex-wrap items-center gap-1.5">
                <EstadoBadge estado={o.estado} />
                {o.faltaRepuesto && <FaltaRepuesto />}
                {o.elevador && <ChipElevador elevador={o.elevador} />}
                <span className="text-xs text-muted-foreground">
                  {formatearNumeroOrden(o.numero)} · {o.entregadoAt ? 'entregado' : 'recibido'} {haceCuanto(o.entregadoAt ?? o.ingresoAt)}
                </span>
              </span>
            </span>
            {o.total > 0 && <span className="text-sm font-semibold tabular-nums">{formatearCLP(o.total)}</span>}
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
