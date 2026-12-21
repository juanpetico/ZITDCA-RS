import { NOMBRE_TIPO_TRABAJO, TIPOS_TRABAJO, type TipoTrabajo } from '@zitdcars/shared';
import { CheckIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Chips de selección múltiple con el tipo de trabajo que pide el cliente. */
export function ChipsTiposTrabajo({ value, onChange }: { value: TipoTrabajo[]; onChange(t: TipoTrabajo[]): void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {TIPOS_TRABAJO.map((t) => {
        const activa = value.includes(t);
        return (
          <button
            key={t}
            type="button"
            aria-pressed={activa}
            onClick={() => onChange(activa ? value.filter((x) => x !== t) : [...value, t])}
            className={cn(
              'flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring',
              activa ? 'border-primary bg-accent text-foreground' : 'border-border text-sidebar-foreground hover:bg-realce',
            )}
          >
            {activa && <CheckIcon className="size-3.5" aria-hidden="true" />}
            {NOMBRE_TIPO_TRABAJO[t]}
          </button>
        );
      })}
    </div>
  );
}

/** Etiquetas de solo lectura con los tipos de trabajo de una orden. */
export function EtiquetasTiposTrabajo({ tipos }: { tipos: TipoTrabajo[] }) {
  if (tipos.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Tipo de trabajo">
      {tipos.map((t) => (
        <li key={t} className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold">
          {NOMBRE_TIPO_TRABAJO[t]}
        </li>
      ))}
    </ul>
  );
}
