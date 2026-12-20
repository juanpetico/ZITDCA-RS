import { formatearTelefono, type ClienteListado } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { Building2Icon, ChevronRightIcon, Loader2Icon, PlusIcon, SearchIcon, UserRoundIcon, UsersIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { Encabezado } from '@/components/encabezado';
import { ChipPatente } from '@/components/patente';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useDebounced } from '@/hooks/use-debounced';
import { mensajeDeError } from '@/lib/api';
import { clientesQuery } from '@/lib/clientes';

const busquedaSchema = z.object({
  q: z.string().max(100).optional().catch(undefined),
  tipo: z.enum(['todos', 'persona', 'empresa']).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/clientes/')({
  validateSearch: busquedaSchema,
  component: Clientes,
});

function Clientes() {
  const { q = '', tipo = 'todos' } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [texto, setTexto] = useState(q);
  const debounced = useDebounced(texto);

  // El texto escrito se refleja en la URL (con pausa), así el botón "atrás" vuelve a la misma búsqueda.
  useEffect(() => {
    if (debounced !== q) void navigate({ search: (s) => ({ ...s, q: debounced || undefined }), replace: true });
  }, [debounced, q, navigate]);

  const { data, isPending, isError, error, isFetching } = useQuery(clientesQuery(q, tipo));

  return (
    <>
      <Encabezado
        titulo="Clientes y vehículos"
        detalle={data ? `${data.total} ${data.total === 1 ? 'cliente' : 'clientes'}` : ' '}
        acciones={
          <Button asChild>
            <Link to="/clientes/nuevo">
              <PlusIcon aria-hidden="true" /> Nuevo cliente
            </Link>
          </Button>
        }
      />

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Buscar clientes"
            placeholder="Buscar por nombre, teléfono, RUT o patente"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="pl-9"
          />
          {isFetching && !isPending && (
            <Loader2Icon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />
          )}
        </div>
        <Tabs
          value={tipo}
          onValueChange={(t) =>
            void navigate({ search: (s) => ({ ...s, tipo: t === 'todos' ? undefined : (t as 'persona' | 'empresa') }), replace: true })
          }
        >
          <TabsList className="h-11! w-full md:w-auto">
            <TabsTrigger value="todos" className="h-full px-4">
              Todos
            </TabsTrigger>
            <TabsTrigger value="persona" className="h-full px-4">
              Personas
            </TabsTrigger>
            <TabsTrigger value="empresa" className="h-full px-4">
              Empresas
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {isPending && (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Cargando clientes">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      )}
      {isError && <p className="text-sm text-destructive">{mensajeDeError(error)}</p>}
      {data && data.clientes.length === 0 && <SinResultados buscando={Boolean(q) || tipo !== 'todos'} q={q} />}
      {data && data.clientes.length > 0 && (
        <ul className="flex flex-col overflow-hidden rounded-xl border border-sidebar-border bg-card">
          {data.clientes.map((c) => (
            <FilaCliente key={c.id} cliente={c} />
          ))}
        </ul>
      )}
    </>
  );
}

function FilaCliente({ cliente: c }: { cliente: ClienteListado }) {
  const Icono = c.tipo === 'empresa' ? Building2Icon : UserRoundIcon;
  return (
    <li className="border-b border-sidebar-border last:border-b-0">
      <Link
        to="/clientes/$clienteId"
        params={{ clienteId: c.id }}
        className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors hover:bg-white/[0.03] md:grid-cols-[auto_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.5fr)_auto]"
      >
        <span className="flex size-9 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
          <Icono className="size-4" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold">{c.nombre}</span>
          <span className="truncate text-[13px] text-muted-foreground md:hidden">
            {formatearTelefono(c.telefono)}
            {c.patentes.length > 0 && ` · ${c.patentes.length} ${c.patentes.length === 1 ? 'vehículo' : 'vehículos'}`}
          </span>
          {c.contactoNombre && <span className="hidden truncate text-[13px] text-muted-foreground md:block">Contacto: {c.contactoNombre}</span>}
        </span>
        <span className="hidden text-sm text-silver md:block">{formatearTelefono(c.telefono)}</span>
        <span className="hidden flex-wrap gap-1.5 md:flex">
          {c.patentes.slice(0, 4).map((p) => (
            <ChipPatente key={p} valor={p} />
          ))}
          {c.patentes.length > 4 && <span className="text-[13px] text-muted-foreground">+{c.patentes.length - 4}</span>}
        </span>
        <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}

function SinResultados({ buscando, q }: { buscando: boolean; q: string }) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-12 text-center">
      <UsersIcon className="size-8 text-muted-foreground" aria-hidden="true" />
      {buscando ? (
        <>
          <h2 className="font-heading text-lg font-semibold tracking-wide">Sin resultados{q && ` para “${q}”`}</h2>
          <p className="text-sm text-muted-foreground">Prueba con otra parte del nombre, el teléfono o la patente.</p>
        </>
      ) : (
        <>
          <h2 className="font-heading text-lg font-semibold tracking-wide">Aún no hay clientes</h2>
          <p className="text-sm text-muted-foreground">Registra el primero para empezar a asociarle sus vehículos.</p>
          <Button asChild className="mt-2">
            <Link to="/clientes/nuevo">
              <PlusIcon aria-hidden="true" /> Nuevo cliente
            </Link>
          </Button>
        </>
      )}
    </section>
  );
}
