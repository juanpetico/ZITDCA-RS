import type { OrdenDetalle } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { FilePlusIcon, Loader2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { presupuestosQuery } from '@/lib/presupuestos';
import { ListaPresupuestos } from './lista-presupuestos';
import { useNuevoPresupuesto } from './nuevo-presupuesto';

/** Presupuestos de una orden, con el botón para hacer uno nuevo. */
export function PresupuestosOrden({ orden }: { orden: OrdenDetalle }) {
  const { data } = useQuery(presupuestosQuery({ estado: 'todos', ordenId: orden.id }));
  const nuevo = useNuevoPresupuesto();
  const hay = (data?.presupuestos.length ?? 0) > 0;

  return (
    <section aria-labelledby="presupuestos-orden" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="presupuestos-orden" className="font-heading text-lg font-semibold tracking-wide">
          Presupuestos
        </h2>
        <Button size="sm" variant={hay ? 'outline' : 'default'} disabled={nuevo.pendiente} onClick={() => nuevo.crear({ ordenId: orden.id })}>
          {nuevo.pendiente ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : <FilePlusIcon aria-hidden="true" />}
          Hacer presupuesto
        </Button>
      </div>
      {hay ? (
        <ListaPresupuestos presupuestos={data!.presupuestos} mostrarCliente={false} />
      ) : (
        <p className="text-sm text-muted-foreground">
          Arma el presupuesto y envíalo por WhatsApp. Lo que el cliente apruebe se suma a esta orden.
        </p>
      )}
    </section>
  );
}
