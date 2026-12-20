import { useQuery } from '@tanstack/react-query';
import { ClipboardListIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { mensajeDeError } from '@/lib/api';
import { ordenesQuery } from '@/lib/ordenes';
import { ListaOrdenes } from './lista-ordenes';

/** Historial de órdenes de un vehículo o de un cliente. */
export function HistorialOrdenes({ vehiculoId, clienteId }: { vehiculoId?: string; clienteId?: string }) {
  const { data, isPending, isError, error } = useQuery(ordenesQuery({ estado: 'todas', vehiculoId, clienteId }));

  return (
    <section aria-labelledby="historial" className="flex flex-col gap-3">
      <h2 id="historial" className="font-heading text-lg font-semibold tracking-wide">
        Historial {data && data.ordenes.length > 0 && <span className="text-muted-foreground">({data.ordenes.length})</span>}
      </h2>
      {isPending && <Skeleton className="h-24 rounded-xl" />}
      {isError && <p className="text-sm text-destructive">{mensajeDeError(error)}</p>}
      {data && data.ordenes.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-10 text-center">
          <ClipboardListIcon className="size-7 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">Todavía no hay trabajos registrados.</p>
        </div>
      )}
      {data && data.ordenes.length > 0 && <ListaOrdenes ordenes={data.ordenes} mostrarCliente={!clienteId} />}
    </section>
  );
}
