import type { PresupuestoInput } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Building2Icon, CarIcon, Loader2Icon, SearchIcon, UserRoundIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Patente } from '@/components/patente';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useDebounced } from '@/hooks/use-debounced';
import { mensajeDeError } from '@/lib/api';
import { busquedaQuery } from '@/lib/clientes';
import { useCrearPresupuesto } from '@/lib/presupuestos';

/** Crea el borrador y abre su ficha. Para órdenes, vehículos o clientes ya conocidos. */
export function useNuevoPresupuesto() {
  const crear = useCrearPresupuesto();
  const navigate = useNavigate();
  return {
    pendiente: crear.isPending,
    crear: (datos: PresupuestoInput) =>
      crear.mutate(datos, {
        onSuccess: (p) => void navigate({ to: '/presupuestos/$presupuestoId', params: { presupuestoId: p.id } }),
        onError: (e) => toast.error(mensajeDeError(e)),
      }),
  };
}

/** Presupuesto suelto (sin orden): se busca el vehículo o el cliente. */
export function NuevoPresupuestoDialog({ open, onOpenChange }: { open: boolean; onOpenChange(a: boolean): void }) {
  const [texto, setTexto] = useState('');
  const q = useDebounced(texto.trim());
  const { data, isFetching } = useQuery(busquedaQuery(q));
  const nuevo = useNuevoPresupuesto();
  const vacio = q.length >= 2 && data && data.vehiculos.length === 0 && data.clientes.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl tracking-wide">Nuevo presupuesto</DialogTitle>
          <DialogDescription>
            Para un auto que está en el taller, hazlo desde su orden. Aquí, uno suelto: elige el vehículo o el cliente.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Buscar vehículo o cliente"
            placeholder="Patente, nombre, RUT o teléfono"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="pl-9"
            autoFocus
          />
          {(isFetching || nuevo.pendiente) && (
            <Loader2Icon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />
          )}
        </div>
        <div className="flex max-h-80 flex-col gap-1 overflow-y-auto">
          {vacio && <p className="px-1 py-4 text-center text-sm text-muted-foreground">Sin resultados. Crea primero el cliente.</p>}
          {data?.vehiculos.map((v) => (
            <button
              key={v.id}
              type="button"
              disabled={nuevo.pendiente}
              onClick={() => nuevo.crear({ vehiculoId: v.id })}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-white/5"
            >
              <CarIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <Patente valor={v.patente} className="text-base" />
              <span className="min-w-0 truncate text-sm">
                {v.marca} {v.modelo}
                <span className="text-muted-foreground"> · {v.cliente.nombre}</span>
              </span>
            </button>
          ))}
          {data?.clientes.map((c) => {
            const Icono = c.tipo === 'empresa' ? Building2Icon : UserRoundIcon;
            return (
              <button
                key={c.id}
                type="button"
                disabled={nuevo.pendiente}
                onClick={() => nuevo.crear({ clienteId: c.id })}
                className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-white/5"
              >
                <Icono className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 truncate text-sm">
                  {c.nombre}
                  <span className="text-muted-foreground"> · sin vehículo</span>
                </span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
