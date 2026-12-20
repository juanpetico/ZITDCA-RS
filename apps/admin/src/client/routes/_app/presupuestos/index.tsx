import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { FileTextIcon, Loader2Icon, PlusIcon, SearchIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { Encabezado } from '@/components/encabezado';
import { ListaPresupuestos } from '@/components/presupuestos/lista-presupuestos';
import { NuevoPresupuestoDialog } from '@/components/presupuestos/nuevo-presupuesto';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useDebounced } from '@/hooks/use-debounced';
import { mensajeDeError } from '@/lib/api';
import { presupuestosQuery } from '@/lib/presupuestos';

const VISTAS = ['pendientes', 'respondidos', 'todos'] as const;

export const Route = createFileRoute('/_app/presupuestos/')({
  validateSearch: z.object({
    vista: z.enum(VISTAS).optional().catch(undefined),
    q: z.string().max(100).optional().catch(undefined),
  }),
  component: Presupuestos,
});

function Presupuestos() {
  const { vista = 'pendientes', q = '' } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [texto, setTexto] = useState(q);
  const [nuevo, setNuevo] = useState(false);
  const debounced = useDebounced(texto);

  useEffect(() => {
    if (debounced !== q) void navigate({ search: (s) => ({ ...s, q: debounced || undefined }), replace: true });
  }, [debounced, q, navigate]);

  const { data, isPending, isError, error, isFetching } = useQuery(presupuestosQuery({ estado: vista, q: q || undefined }));
  const n = data?.presupuestos.length ?? 0;

  return (
    <>
      <Encabezado
        titulo="Presupuestos"
        detalle={data ? (vista === 'pendientes' ? `${n} esperando respuesta o por enviar` : `${n} ${n === 1 ? 'presupuesto' : 'presupuestos'}`) : ' '}
        acciones={
          <Button onClick={() => setNuevo(true)}>
            <PlusIcon aria-hidden="true" /> Nuevo presupuesto
          </Button>
        }
      />

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Buscar presupuestos"
            placeholder="Patente, cliente o número (P-12)"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="pl-9"
          />
          {isFetching && !isPending && (
            <Loader2Icon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />
          )}
        </div>
        <Tabs
          value={vista}
          onValueChange={(v) =>
            void navigate({ search: (s) => ({ ...s, vista: v === 'pendientes' ? undefined : (v as (typeof VISTAS)[number]) }), replace: true })
          }
        >
          <TabsList className="h-11! w-full md:w-auto">
            <TabsTrigger value="pendientes" className="h-full px-4">
              Pendientes
            </TabsTrigger>
            <TabsTrigger value="respondidos" className="h-full px-4">
              Respondidos
            </TabsTrigger>
            <TabsTrigger value="todos" className="h-full px-4">
              Todos
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {isPending && (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Cargando presupuestos">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      )}
      {isError && <p className="text-sm text-destructive">{mensajeDeError(error)}</p>}
      {data && n === 0 && (
        <section className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <FileTextIcon className="size-8 text-muted-foreground" aria-hidden="true" />
          {q ? (
            <h2 className="font-heading text-lg font-semibold tracking-wide">Sin resultados para “{q}”</h2>
          ) : vista === 'pendientes' ? (
            <>
              <h2 className="font-heading text-lg font-semibold tracking-wide">Nada pendiente</h2>
              <p className="max-w-sm text-sm text-muted-foreground">
                Haz un presupuesto desde la orden del auto (botón “Hacer presupuesto”) o uno suelto para un cliente.
              </p>
            </>
          ) : (
            <h2 className="font-heading text-lg font-semibold tracking-wide">Todavía no hay presupuestos aquí</h2>
          )}
        </section>
      )}
      {data && n > 0 && <ListaPresupuestos presupuestos={data.presupuestos} />}
      <NuevoPresupuestoDialog open={nuevo} onOpenChange={setNuevo} />
    </>
  );
}
