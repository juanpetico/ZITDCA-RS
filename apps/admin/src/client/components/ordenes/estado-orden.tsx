import { NOMBRE_ESTADO, type EstadoOrden } from '@zitdcars/shared';
import { PackageXIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Color de cada estado (paleta del mockup). */
export const COLOR_ESTADO: Record<EstadoOrden, string> = {
  recibido: 'bg-link/15 text-link',
  presupuesto: 'bg-warn/15 text-warn',
  en_reparacion: 'bg-primary/20 text-[#9DB8FF] light:bg-primary/12 light:text-primary',
  listo: 'bg-ok/15 text-ok',
  entregado: 'bg-secondary text-muted-foreground',
  cancelada: 'bg-danger/15 text-danger',
};

export function EstadoBadge({ estado, className }: { estado: EstadoOrden; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold whitespace-nowrap',
        COLOR_ESTADO[estado],
        className,
      )}
    >
      {NOMBRE_ESTADO[estado]}
    </span>
  );
}

export function FaltaRepuesto({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-full border border-warn/40 px-2 text-xs font-semibold whitespace-nowrap text-warn',
        className,
      )}
    >
      <PackageXIcon className="size-3.5" aria-hidden="true" />
      Falta repuesto
    </span>
  );
}

/** "Elevador 1" en chip. */
export function ChipElevador({ elevador }: { elevador: number }) {
  return (
    <span className="inline-flex h-6 items-center rounded-full bg-secondary px-2.5 text-xs font-semibold whitespace-nowrap text-silver">
      Elevador {elevador}
    </span>
  );
}
