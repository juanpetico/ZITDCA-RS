import { formatearPatente } from '@zitdcars/shared';
import { cn } from '@/lib/utils';

/** Patente con la tipografía del mockup: `RTPX·18`. */
export function Patente({ valor, className, grande }: { valor: string; className?: string; grande?: boolean }) {
  return (
    <span
      className={cn(
        'font-heading font-semibold tracking-[0.06em] whitespace-nowrap',
        grande ? 'text-3xl' : 'text-[15px]',
        className,
      )}
    >
      {formatearPatente(valor)}
    </span>
  );
}

/** Patente en "chip", para listas de vehículos de un cliente. */
export function ChipPatente({ valor }: { valor: string }) {
  return (
    <span className="inline-flex h-6 items-center rounded-md border border-border bg-secondary px-2 font-heading text-[13px] font-semibold tracking-[0.06em]">
      {formatearPatente(valor)}
    </span>
  );
}
