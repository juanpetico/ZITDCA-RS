import { cn } from '@/lib/utils';

/** Selector segmentado (radios con aspecto de botones), p. ej. Ingreso / Gasto. */
export function Opciones<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambio,
  className,
}: {
  etiqueta: string;
  opciones: { valor: T; texto: string; deshabilitado?: boolean }[];
  valor: T;
  onCambio(v: T): void;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className={cn('grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-sidebar p-1', className)}>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={valor === o.valor}
          disabled={o.deshabilitado}
          onClick={() => onCambio(o.valor)}
          className={cn(
            'min-h-9 rounded-md px-2 text-sm font-semibold transition-colors disabled:opacity-40',
            valor === o.valor ? 'bg-primary text-primary-foreground' : 'text-sidebar-foreground hover:bg-white/5',
          )}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}
