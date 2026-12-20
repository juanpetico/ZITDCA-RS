import { Link } from '@tanstack/react-router';
import { SearchXIcon, TriangleAlertIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, mensajeDeError } from '@/lib/api';

/** Esqueleto genérico de una ficha mientras carga. */
export function FichaCargando() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando">
      <Skeleton className="h-10 w-2/3 max-w-md" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-56 rounded-xl" />
        <Skeleton className="h-56 rounded-xl" />
      </div>
    </div>
  );
}

/** Error al cargar una ficha: 404 con salida a la lista, o el mensaje del error. */
export function FichaError({ error, volverA, textoVolver }: { error: unknown; volverA: '/clientes' | '/ordenes' | '/presupuestos'; textoVolver: string }) {
  const noExiste = error instanceof ApiError && error.status === 404;
  const Icono = noExiste ? SearchXIcon : TriangleAlertIcon;
  return (
    <section className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-12 text-center">
      <Icono className="size-8 text-muted-foreground" aria-hidden="true" />
      <h1 className="font-heading text-xl font-semibold tracking-wide">{noExiste ? 'No existe o fue borrado' : 'No se pudo cargar'}</h1>
      {!noExiste && <p className="text-sm text-muted-foreground">{mensajeDeError(error)}</p>}
      <Link to={volverA} className="text-link hover:underline">
        {textoVolver}
      </Link>
    </section>
  );
}
