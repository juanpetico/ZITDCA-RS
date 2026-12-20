import { HardHatIcon } from 'lucide-react';
import { seccion, type Seccion } from '@/lib/nav';
import { Encabezado } from './encabezado';

/** Página provisoria de una sección que se construye en una fase posterior. */
export function EnConstruccion({ to }: { to: Seccion['to'] }) {
  const s = seccion(to);
  return (
    <>
      <Encabezado titulo={s.label} />
      <section className="flex flex-col items-start gap-3 rounded-xl border border-sidebar-border bg-card p-6">
        <div className="flex size-11 items-center justify-center rounded-lg bg-accent text-link">
          <HardHatIcon className="size-5" aria-hidden="true" />
        </div>
        <h2 className="font-heading text-lg font-semibold tracking-wide">En construcción · Fase {s.fase}</h2>
        <p className="max-w-prose text-sm text-muted-foreground">{s.descripcion}</p>
      </section>
    </>
  );
}
