import { formatearNumeroOrden, type OrdenListado } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Building2Icon, CarIcon, HistoryIcon, Loader2Icon, SearchIcon, UserRoundIcon, WrenchIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Patente } from '@/components/patente';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useDebounced } from '@/hooks/use-debounced';
import { busquedaQuery } from '@/lib/clientes';
import { ordenesQuery } from '@/lib/ordenes';

/**
 * Abre la pantalla del presupuesto nuevo para una orden, un vehículo o un cliente. No crea nada:
 * el presupuesto se registra recién cuando se guarda ahí.
 */
export function useNuevoPresupuesto() {
  const navigate = useNavigate();
  return {
    pendiente: false,
    crear: (datos: { ordenId?: string; vehiculoId?: string; clienteId?: string }) =>
      void navigate({ to: '/presupuestos/nuevo', search: datos }),
  };
}

/** Presupuesto suelto (sin orden): se busca el vehículo o el cliente. */
export function NuevoPresupuestoDialog({ open, onOpenChange }: { open: boolean; onOpenChange(a: boolean): void }) {
  const [texto, setTexto] = useState('');
  const q = useDebounced(texto.trim());
  const { data, isFetching } = useQuery(busquedaQuery(q));
  const nuevo = useNuevoPresupuesto();
  const buscando = q.length >= 2;
  const vacio = buscando && data && data.vehiculos.length === 0 && data.clientes.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl tracking-wide">Nuevo presupuesto</DialogTitle>
          <DialogDescription>
            Elige un auto del taller, uno atendido hace poco o busca el vehículo o el cliente.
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
        {!buscando && <Sugerencias open={open} pendiente={nuevo.pendiente} crear={nuevo.crear} />}
        <div className="flex max-h-80 flex-col gap-1 overflow-y-auto empty:hidden">
          {vacio && <p className="px-1 py-4 text-center text-sm text-muted-foreground">Sin resultados. Crea primero el cliente.</p>}
          {buscando && data?.vehiculos.map((v) => (
            <button
              key={v.id}
              type="button"
              disabled={nuevo.pendiente}
              onClick={() => nuevo.crear({ vehiculoId: v.id })}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-realce"
            >
              <CarIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <Patente valor={v.patente} className="text-base" />
              <span className="min-w-0 truncate text-sm">
                {v.marca} {v.modelo}
                <span className="text-muted-foreground"> · {v.cliente.nombre}</span>
              </span>
            </button>
          ))}
          {buscando && data?.clientes.map((c) => {
            const Icono = c.tipo === 'empresa' ? Building2Icon : UserRoundIcon;
            return (
              <button
                key={c.id}
                type="button"
                disabled={nuevo.pendiente}
                onClick={() => nuevo.crear({ clienteId: c.id })}
                className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-realce"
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

const claseFila = 'flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-realce disabled:opacity-50';

/**
 * Con la búsqueda vacía: los autos que están en el taller (el presupuesto queda ligado a su orden)
 * y los últimos atendidos, para elegir con un toque sin escribir.
 */
function Sugerencias({ open, pendiente, crear }: { open: boolean; pendiente: boolean; crear(d: { ordenId?: string; vehiculoId?: string; clienteId?: string }): void }) {
  const activas = useQuery({ ...ordenesQuery({ estado: 'activas' }), enabled: open });
  const todas = useQuery({ ...ordenesQuery({ estado: 'todas' }), enabled: open });

  const enTaller = activas.data?.ordenes ?? [];
  const ocupados = new Set(enTaller.map((o) => o.vehiculo.id));
  const recientes: OrdenListado[] = [];
  for (const o of todas.data?.ordenes ?? []) {
    if (recientes.length >= 6) break;
    if (ocupados.has(o.vehiculo.id) || recientes.some((r) => r.vehiculo.id === o.vehiculo.id)) continue;
    recientes.push(o);
  }

  if (activas.isPending && todas.isPending) {
    return (
      <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2Icon className="size-4 animate-spin" aria-hidden="true" /> Cargando…
      </p>
    );
  }
  if (enTaller.length === 0 && recientes.length === 0) {
    return <p className="px-1 py-4 text-center text-sm text-muted-foreground">Escribe para buscar el vehículo o el cliente.</p>;
  }

  return (
    <div className="flex max-h-96 flex-col gap-3 overflow-y-auto">
      {enTaller.length > 0 && (
        <Seccion icono={<WrenchIcon />} titulo="En el taller ahora">
          {enTaller.map((o) => (
            <button key={o.id} type="button" disabled={pendiente} onClick={() => crear({ ordenId: o.id })} className={claseFila}>
              <Patente valor={o.vehiculo.patente} className="text-base" />
              <span className="min-w-0 flex-1 truncate text-sm">
                {o.vehiculo.marca} {o.vehiculo.modelo}
                <span className="text-muted-foreground"> · {o.cliente.nombre}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{formatearNumeroOrden(o.numero)}</span>
            </button>
          ))}
        </Seccion>
      )}
      {recientes.length > 0 && (
        <Seccion icono={<HistoryIcon />} titulo="Atendidos hace poco">
          {recientes.map((o) => (
            <button key={o.vehiculo.id} type="button" disabled={pendiente} onClick={() => crear({ vehiculoId: o.vehiculo.id })} className={claseFila}>
              <CarIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <Patente valor={o.vehiculo.patente} className="text-base" />
              <span className="min-w-0 truncate text-sm">
                {o.vehiculo.marca} {o.vehiculo.modelo}
                <span className="text-muted-foreground"> · {o.cliente.nombre}</span>
              </span>
            </button>
          ))}
        </Seccion>
      )}
    </div>
  );
}

function Seccion({ icono, titulo, children }: { icono: ReactNode; titulo: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="flex items-center gap-1.5 px-1 text-xs font-semibold text-muted-foreground uppercase [&_svg]:size-3.5">
        <span aria-hidden="true" className="contents">{icono}</span>
        {titulo}
      </h3>
      {children}
    </section>
  );
}
