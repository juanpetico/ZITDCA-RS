import { formatearPatente, formatearTelefono, type VehiculoDetalle } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Loader2Icon, SearchIcon } from 'lucide-react';
import { useDeferredValue, useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { mensajeDeError } from '@/lib/api';
import { clientesQuery, useGuardarVehiculo } from '@/lib/clientes';
import { cn } from '@/lib/utils';

/** Traspasa un vehículo a otro cliente (p. ej. cuando el auto se vende). */
export function TraspasarDialog({
  open,
  onOpenChange,
  vehiculo,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  vehiculo: VehiculoDetalle;
}) {
  const [q, setQ] = useState('');
  const [elegido, setElegido] = useState<string | null>(null);
  const busqueda = useDeferredValue(q);
  const { data, isFetching } = useQuery({ ...clientesQuery(busqueda, 'todos'), enabled: open && busqueda.trim().length >= 2 });
  const guardar = useGuardarVehiculo(vehiculo.id);
  const id = useId();
  const candidatos = (data?.clientes ?? []).filter((c) => c.id !== vehiculo.clienteId).slice(0, 8);

  function confirmar() {
    if (!elegido) return;
    const nuevo = candidatos.find((c) => c.id === elegido);
    guardar.mutate(
      {
        clienteId: elegido,
        patente: vehiculo.patente,
        marca: vehiculo.marca,
        modelo: vehiculo.modelo,
        anio: vehiculo.anio,
        notas: vehiculo.notas,
      },
      {
        onSuccess: () => {
          toast.success(`${formatearPatente(vehiculo.patente)} traspasado a ${nuevo?.nombre ?? 'otro cliente'}`);
          onOpenChange(false);
          setQ('');
          setElegido(null);
        },
        onError: (e) => toast.error(mensajeDeError(e)),
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl tracking-wide">Cambiar dueño</DialogTitle>
          <DialogDescription>
            {formatearPatente(vehiculo.patente)} es hoy de {vehiculo.cliente.nombre}. Busca al nuevo dueño. Si no existe, créalo
            primero en Clientes.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            aria-label="Buscar cliente"
            placeholder="Nombre, teléfono o RUT"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setElegido(null);
            }}
            className="pl-9"
            autoFocus
          />
          {isFetching && <Loader2Icon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
        </div>

        <div role="radiogroup" aria-label="Nuevo dueño" className="flex max-h-72 flex-col gap-1 overflow-y-auto">
          {busqueda.trim().length >= 2 && candidatos.length === 0 && !isFetching && (
            <p className="py-4 text-center text-sm text-muted-foreground">Sin resultados.</p>
          )}
          {candidatos.map((c) => (
            <label
              key={c.id}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring',
                elegido === c.id ? 'border-primary bg-accent' : 'border-transparent hover:bg-white/5',
              )}
            >
              <input type="radio" name={id} className="sr-only" checked={elegido === c.id} onChange={() => setElegido(c.id)} />
              <span className="flex flex-col">
                <span className="text-sm font-semibold">{c.nombre}</span>
                <span className="text-[13px] text-muted-foreground">{formatearTelefono(c.telefono)}</span>
              </span>
            </label>
          ))}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={!elegido || guardar.isPending}>
            {guardar.isPending && <Loader2Icon className="animate-spin" aria-hidden="true" />}
            Traspasar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
