import { formatearPatente, formatearTelefono } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Building2Icon, CarIcon, Loader2Icon, PlusIcon, SearchIcon, UserRoundIcon } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Patente } from '@/components/patente';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useDebounced } from '@/hooks/use-debounced';
import { busquedaQuery } from '@/lib/clientes';
import { cn } from '@/lib/utils';

const Contexto = createContext<{ abrir(): void } | null>(null);

/** Abre la búsqueda global desde cualquier botón. */
export function useBusquedaGlobal() {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useBusquedaGlobal fuera de <BusquedaGlobal>');
  return ctx;
}

/** ¿El foco está en un campo donde "/" se escribe en vez de abrir la búsqueda? */
function escribiendo(el: EventTarget | null) {
  return el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

/**
 * Búsqueda por patente, nombre, teléfono o RUT desde cualquier pantalla.
 * Se abre con Ctrl+K / ⌘K, con "/" o con los botones de la barra.
 */
export function BusquedaGlobal({ children }: { children: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const abrir = useCallback(() => setAbierto(true), []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAbierto((a) => !a);
      } else if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !escribiendo(e.target)) {
        e.preventDefault();
        setAbierto(true);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const ctx = useMemo(() => ({ abrir }), [abrir]);

  return (
    <Contexto.Provider value={ctx}>
      {children}
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="top-4 translate-y-0 gap-0 overflow-hidden p-0 sm:top-[15%] sm:max-w-xl" showCloseButton={false}>
          <DialogHeader className="sr-only">
            <DialogTitle>Buscar</DialogTitle>
            <DialogDescription>Busca vehículos por patente o clientes por nombre, teléfono o RUT.</DialogDescription>
          </DialogHeader>
          {abierto && <Resultados cerrar={() => setAbierto(false)} />}
        </DialogContent>
      </Dialog>
    </Contexto.Provider>
  );
}

function Resultados({ cerrar }: { cerrar(): void }) {
  const [q, setQ] = useState('');
  const debounced = useDebounced(q.trim(), 200);
  const navigate = useNavigate();
  const { data, isFetching } = useQuery(busquedaQuery(debounced));
  const corto = q.trim().length < 2;
  const vehiculos = corto ? [] : (data?.vehiculos ?? []);
  const clientes = corto ? [] : (data?.clientes ?? []);
  const esperando = !corto && (debounced !== q.trim() || isFetching);

  // Los resultados llegan después de escribir: al cambiar, se selecciona el primero
  // (si no, cmdk deja marcada la acción "Crear cliente", que estaba sola antes).
  const primero = vehiculos[0] ? `v-${vehiculos[0].id}` : clientes[0] ? `c-${clientes[0].id}` : 'nuevo-cliente';
  const [seleccion, setSeleccion] = useState(primero);
  useEffect(() => setSeleccion(primero), [primero]);

  function ir(fn: () => Promise<void>) {
    cerrar();
    void fn();
  }

  return (
    <Command shouldFilter={false} value={seleccion} onValueChange={setSeleccion} className="rounded-none! bg-popover p-0" loop>
      <div className="relative pb-1">
        <CommandInput
          value={q}
          onValueChange={setQ}
          placeholder="Patente, nombre, teléfono o RUT…"
          className="text-base"
          autoFocus
        />
        {esperando && (
          <Loader2Icon className="absolute top-1/2 right-5 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />
        )}
      </div>
      <CommandList className="max-h-[min(60dvh,28rem)] p-1">
        {corto && (
          <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-muted-foreground">
            <SearchIcon className="size-6" aria-hidden="true" />
            Escribe al menos 2 letras o números.
            <span className="hidden text-[13px] sm:block">
              Atajo: <kbd className="rounded border border-border px-1.5 py-0.5 text-xs">Ctrl</kbd> +{' '}
              <kbd className="rounded border border-border px-1.5 py-0.5 text-xs">K</kbd>
            </span>
          </div>
        )}
        {!corto && !esperando && <CommandEmpty>Sin resultados para “{q.trim()}”.</CommandEmpty>}

        {vehiculos.length > 0 && (
          <CommandGroup heading="Vehículos">
            {vehiculos.map((v) => (
              <CommandItem
                key={v.id}
                value={`v-${v.id}`}
                onSelect={() => ir(() => navigate({ to: '/vehiculos/$vehiculoId', params: { vehiculoId: v.id } }))}
                className="gap-3 py-2.5"
              >
                <CarIcon className="text-muted-foreground" aria-hidden="true" />
                <Patente valor={v.patente} className="w-20" />
                <span className="min-w-0 flex-1 truncate text-silver">
                  {v.marca} {v.modelo}
                </span>
                <span className="max-w-[40%] truncate text-[13px] text-muted-foreground">{v.cliente.nombre}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {clientes.length > 0 && (
          <CommandGroup heading="Clientes">
            {clientes.map((c) => {
              const Icono = c.tipo === 'empresa' ? Building2Icon : UserRoundIcon;
              return (
                <CommandItem
                  key={c.id}
                  value={`c-${c.id}`}
                  onSelect={() => ir(() => navigate({ to: '/clientes/$clienteId', params: { clienteId: c.id } }))}
                  className="gap-3 py-2.5"
                >
                  <Icono className="text-muted-foreground" aria-hidden="true" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium">{c.nombre}</span>
                    <span className="truncate text-[13px] text-muted-foreground">
                      {formatearTelefono(c.telefono)}
                      {c.patentes.length > 0 && ` · ${c.patentes.map(formatearPatente).join(', ')}`}
                    </span>
                  </span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}

        {!corto && (
          <CommandGroup heading="Acciones">
            <CommandItem value="nuevo-cliente" onSelect={() => ir(() => navigate({ to: '/clientes/nuevo' }))} className="gap-3 py-2.5">
              <PlusIcon aria-hidden="true" /> Crear cliente nuevo
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
}

/** Botón con aspecto de campo de búsqueda (barra lateral). */
export function BotonBusqueda({ className }: { className?: string }) {
  const { abrir } = useBusquedaGlobal();
  return (
    <button
      type="button"
      onClick={abrir}
      className={cn(
        'flex h-10 w-full items-center gap-2 rounded-lg border border-input bg-background/40 px-3 text-sm text-muted-foreground transition-colors hover:border-ring/60 hover:text-foreground',
        className,
      )}
    >
      <SearchIcon className="size-4" aria-hidden="true" />
      <span className="flex-1 text-left">Buscar…</span>
      <kbd className="rounded border border-border px-1.5 text-[11px]">Ctrl K</kbd>
    </button>
  );
}
