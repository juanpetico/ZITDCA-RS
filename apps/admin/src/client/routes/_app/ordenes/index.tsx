import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { ClipboardListIcon, Loader2Icon, PlusIcon, SearchIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { Encabezado } from '@/components/encabezado';
import { ListaOrdenes } from '@/components/ordenes/lista-ordenes';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useDebounced } from '@/hooks/use-debounced';
import { mensajeDeError } from '@/lib/api';
import { ordenesQuery } from '@/lib/ordenes';

const VISTAS = ['activas', 'entregado', 'todas'] as const;

export const Route = createFileRoute('/_app/ordenes/')({
  validateSearch: z.object({
    vista: z.enum(VISTAS).optional().catch(undefined),
    q: z.string().max(100).optional().catch(undefined),
  }),
  component: Ordenes,
});

function Ordenes() {
  const { vista = 'activas', q = '' } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [texto, setTexto] = useState(q);
  const debounced = useDebounced(texto);

  useEffect(() => {
    if (debounced !== q) void navigate({ search: (s) => ({ ...s, q: debounced || undefined }), replace: true });
  }, [debounced, q, navigate]);

  const { data, isPending, isError, error, isFetching } = useQuery(ordenesQuery({ estado: vista, q: q || undefined }));

  return (
    <>
      <Encabezado
        titulo="Órdenes de trabajo"
        detalle={data ? `${data.ordenes.length} ${vista === 'activas' ? 'en el taller' : data.ordenes.length === 1 ? 'orden' : 'órdenes'}` : ' '}
        acciones={
          <Button asChild>
            <Link to="/ordenes/nueva">
              <PlusIcon aria-hidden="true" /> Recibir vehículo
            </Link>
          </Button>
        }
      />

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Buscar órdenes"
            placeholder="Patente, cliente o número (OT-12)"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="pl-9"
          />
          {isFetching && !isPending && (
            <Loader2Icon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />
          )}
        </div>
        <Tabs value={vista} onValueChange={(v) => void navigate({ search: (s) => ({ ...s, vista: v === 'activas' ? undefined : (v as (typeof VISTAS)[number]) }), replace: true })}>
          <TabsList className="h-11! w-full md:w-auto">
            <TabsTrigger value="activas" className="h-full px-4">
              En el taller
            </TabsTrigger>
            <TabsTrigger value="entregado" className="h-full px-4">
              Entregadas
            </TabsTrigger>
            <TabsTrigger value="todas" className="h-full px-4">
              Todas
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {isPending && (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Cargando órdenes">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      )}
      {isError && <p className="text-sm text-destructive">{mensajeDeError(error)}</p>}
      {data && data.ordenes.length === 0 && (
        <section className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <ClipboardListIcon className="size-8 text-muted-foreground" aria-hidden="true" />
          {q ? (
            <h2 className="font-heading text-lg font-semibold tracking-wide">Sin resultados para “{q}”</h2>
          ) : vista === 'activas' ? (
            <>
              <h2 className="font-heading text-lg font-semibold tracking-wide">No hay autos en el taller</h2>
              <p className="text-sm text-muted-foreground">Cuando llegue uno, regístralo desde aquí o desde el celular.</p>
              <Button asChild className="mt-2">
                <Link to="/ordenes/nueva">
                  <PlusIcon aria-hidden="true" /> Recibir vehículo
                </Link>
              </Button>
            </>
          ) : (
            <h2 className="font-heading text-lg font-semibold tracking-wide">Todavía no hay órdenes aquí</h2>
          )}
        </section>
      )}
      {data && data.ordenes.length > 0 && <ListaOrdenes ordenes={data.ordenes} />}
    </>
  );
}
