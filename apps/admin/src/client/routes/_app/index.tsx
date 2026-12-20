import { Link, createFileRoute } from '@tanstack/react-router';
import { HardHatIcon } from 'lucide-react';
import { Encabezado } from '@/components/encabezado';
import { SECCIONES } from '@/lib/nav';

export const Route = createFileRoute('/_app/')({
  component: Hoy,
});

const fechaHoy = () =>
  new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Santiago' }).format(
    new Date(),
  );

function Hoy() {
  const fecha = fechaHoy();
  return (
    <>
      <Encabezado titulo="Hoy en el taller" detalle={fecha.charAt(0).toUpperCase() + fecha.slice(1)} />

      <section className="flex flex-col items-start gap-3 rounded-xl border border-sidebar-border bg-card p-6">
        <div className="flex size-11 items-center justify-center rounded-lg bg-accent text-link">
          <HardHatIcon className="size-5" aria-hidden="true" />
        </div>
        <h2 className="font-heading text-lg font-semibold tracking-wide">El resumen del día llega en la Fase 7</h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          Aquí se verán los elevadores, las órdenes activas, la agenda, los pendientes y lo que falta por cobrar. Mientras
          tanto, este es el plan de construcción:
        </p>
      </section>

      <section aria-label="Secciones" className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3.5">
        {SECCIONES.filter((s) => s.to !== '/')
          .toSorted((a, b) => a.fase - b.fase)
          .map((s) => (
            <Link
              key={s.to}
              to={s.to}
              className="flex flex-col gap-2 rounded-xl border border-sidebar-border bg-card p-4 transition-colors hover:border-border hover:bg-secondary"
            >
              <div className="flex items-center justify-between">
                <s.icon className="size-5 text-link" aria-hidden="true" />
                <span className="text-xs font-semibold text-muted-foreground">Fase {s.fase}</span>
              </div>
              <span className="font-semibold">{s.label}</span>
              <span className="text-[13px] text-muted-foreground">{s.descripcion}</span>
            </Link>
          ))}
      </section>
    </>
  );
}
