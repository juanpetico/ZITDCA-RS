import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ClipboardListIcon, FileTextIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { mensajeDeError } from '@/lib/api';
import { ordenesQuery } from '@/lib/ordenes';
import { ListaOrdenes } from './lista-ordenes';

/**
 * Historial de órdenes de un vehículo o de un cliente. Con `informe`, muestra el link al informe
 * imprimible ya filtrado (el del vehículo necesita el cliente dueño).
 */
export function HistorialOrdenes({
  vehiculoId,
  clienteId,
  informe,
}: {
  vehiculoId?: string;
  clienteId?: string;
  informe?: { clienteId: string; vehiculoId?: string };
}) {
  const { data, isPending, isError, error } = useQuery(ordenesQuery({ estado: 'todas', vehiculoId, clienteId }));

  return (
    <section aria-labelledby="historial" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="historial" className="font-heading text-lg font-semibold tracking-wide">
          Historial {data && data.ordenes.length > 0 && <span className="text-muted-foreground">({data.ordenes.length})</span>}
        </h2>
        {informe && data && data.ordenes.length > 0 && (
          <Button variant="outline" size="sm" asChild>
            <Link to="/informes" search={{ cliente: informe.clienteId, vehiculos: informe.vehiculoId ? [informe.vehiculoId] : undefined }}>
              <FileTextIcon aria-hidden="true" /> Informe
            </Link>
          </Button>
        )}
      </div>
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
