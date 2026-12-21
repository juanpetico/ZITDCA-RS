import { formatearNumeroOrden, formatearTelefono, ordenItemInputSchema, totalItems, type ClienteDetalle } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useBlocker, useNavigate, useRouter } from '@tanstack/react-router';
import { Building2Icon, Loader2Icon, SaveIcon, UserRoundIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { FichaCargando, FichaError } from '@/components/estado-carga';
import { EditorItems, type GuardarItem, type ItemEditable, type QuitarItem } from '@/components/ordenes/items-orden';
import { Patente } from '@/components/patente';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { mensajeDeError } from '@/lib/api';
import { clienteQuery, vehiculoQuery } from '@/lib/clientes';
import { ordenQuery } from '@/lib/ordenes';
import { useCrearPresupuesto } from '@/lib/presupuestos';

/**
 * Presupuesto nuevo, todavía sin guardar: se arma en memoria y recién al apretar "Guardar"
 * se crea con sus ítems. Si se vuelve atrás sin guardar, no queda nada registrado.
 */
export const Route = createFileRoute('/_app/presupuestos/nuevo')({
  validateSearch: z.object({
    ordenId: z.string().optional().catch(undefined),
    vehiculoId: z.string().optional().catch(undefined),
    clienteId: z.string().optional().catch(undefined),
  }),
  component: NuevoPresupuesto,
});

type Para = {
  ordenId?: string;
  ordenNumero?: number;
  vehiculo: { id: string; patente: string; marca: string; modelo: string; anio: number | null } | null;
  cliente: Pick<ClienteDetalle, 'id' | 'nombre' | 'tipo' | 'telefono'>;
};

function NuevoPresupuesto() {
  const { ordenId, vehiculoId, clienteId } = Route.useSearch();
  const orden = useQuery({ ...ordenQuery(ordenId ?? ''), enabled: Boolean(ordenId) });
  const vehiculo = useQuery({ ...vehiculoQuery(vehiculoId ?? ''), enabled: !ordenId && Boolean(vehiculoId) });
  const cliente = useQuery({ ...clienteQuery(clienteId ?? ''), enabled: !ordenId && !vehiculoId && Boolean(clienteId) });

  const consulta = ordenId ? orden : vehiculoId ? vehiculo : clienteId ? cliente : null;
  if (!consulta) return <FichaError error={new Error('Falta elegir la orden, el vehículo o el cliente.')} volverA="/presupuestos" textoVolver="Volver a presupuestos" />;
  if (consulta.isPending) return <FichaCargando />;
  if (consulta.isError) return <FichaError error={consulta.error} volverA="/presupuestos" textoVolver="Volver a presupuestos" />;

  let para: Para;
  if (ordenId && orden.data) para = { ordenId, ordenNumero: orden.data.numero, vehiculo: orden.data.vehiculo, cliente: orden.data.cliente };
  else if (vehiculoId && vehiculo.data) para = { vehiculo: vehiculo.data, cliente: vehiculo.data.cliente };
  else para = { vehiculo: null, cliente: cliente.data! };

  return <Formulario para={para} />;
}

let siguienteId = 0;

function Formulario({ para }: { para: Para }) {
  const id = useId();
  const navigate = useNavigate();
  const router = useRouter();
  const crear = useCrearPresupuesto();
  const [items, setItems] = useState<ItemEditable[]>([]);
  const [notas, setNotas] = useState('');
  const guardado = useRef(false);
  const sucio = items.length > 0 || notas.trim() !== '';

  useBlocker({
    shouldBlockFn: () => sucio && !guardado.current && !window.confirm('¿Salir sin guardar? El presupuesto no queda registrado.'),
    enableBeforeUnload: () => sucio && !guardado.current,
  });

  // Ítems en memoria: el editor es el mismo de la ficha, con "acciones" que no llaman a la API.
  const guardarItem: GuardarItem = {
    isPending: false,
    mutate({ itemId, ...datos }, opts) {
      const r = ordenItemInputSchema.safeParse(datos);
      if (!r.success) return;
      if (itemId) setItems((xs) => xs.map((x) => (x.id === itemId ? { ...x, ...r.data } : x)));
      else setItems((xs) => [...xs, { id: `nuevo-${++siguienteId}`, ...r.data }]);
      opts?.onSuccess?.();
    },
  };
  const quitarItem: QuitarItem = {
    isPending: false,
    mutate(itemId, opts) {
      setItems((xs) => xs.filter((x) => x.id !== itemId));
      opts?.onSuccess?.();
    },
  };

  function guardar() {
    crear.mutate(
      {
        ordenId: para.ordenId,
        vehiculoId: para.ordenId ? undefined : para.vehiculo?.id,
        clienteId: para.ordenId || para.vehiculo ? undefined : para.cliente.id,
        notas,
        items: items.map(({ tipo, descripcion, cantidad, precioUnitario }) => ({ tipo, descripcion, cantidad, precioUnitario })),
      },
      {
        onSuccess: (p) => {
          guardado.current = true;
          toast.success('Presupuesto guardado');
          void navigate({ to: '/presupuestos/$presupuestoId', params: { presupuestoId: p.id }, replace: true });
        },
        onError: (e) => toast.error(mensajeDeError(e)),
      },
    );
  }

  const IconoCliente = para.cliente.tipo === 'empresa' ? Building2Icon : UserRoundIcon;

  return (
    <>
      <header className="flex flex-col gap-4">
        <button type="button" onClick={() => router.history.back()} className="self-start text-[13px] text-link hover:underline">
          ← Volver
        </button>
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-3xl font-bold tracking-wide md:text-4xl">Nuevo presupuesto</h1>
            {para.ordenNumero != null && (
              <span className="text-sm text-muted-foreground">para la orden {formatearNumeroOrden(para.ordenNumero)}</span>
            )}
          </div>
          {para.vehiculo && (
            <Link to="/vehiculos/$vehiculoId" params={{ vehiculoId: para.vehiculo.id }} className="flex flex-wrap items-baseline gap-x-3 hover:text-link">
              <Patente valor={para.vehiculo.patente} className="text-xl" />
              <span className="text-silver">
                {para.vehiculo.marca} {para.vehiculo.modelo}
                {para.vehiculo.anio && ` ${para.vehiculo.anio}`}
              </span>
            </Link>
          )}
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <IconoCliente className="size-4" aria-hidden="true" />
            {para.cliente.nombre} · {formatearTelefono(para.cliente.telefono)}
          </p>
        </div>
      </header>

      <div className="flex max-w-3xl flex-col gap-6">
        <EditorItems
          titulo="Detalle"
          items={items}
          total={totalItems(items)}
          guardar={guardarItem}
          quitar={quitarItem}
          vacio="Agrega la mano de obra y los repuestos. El cliente podrá aprobarlos todos o solo algunos."
        />

        <section className="flex flex-col gap-2 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
          <div className="flex items-center justify-between">
            <label htmlFor={`${id}-notas`} className="font-heading text-lg font-semibold tracking-wide">
              Condiciones
            </label>
            <span className="text-xs text-muted-foreground">Las ve el cliente</span>
          </div>
          <Textarea
            id={`${id}-notas`}
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Ej: Valores válidos por 15 días. Garantía de 3 meses en mano de obra."
          />
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" onClick={guardar} disabled={items.length === 0 || crear.isPending} className="h-12">
            {crear.isPending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : <SaveIcon aria-hidden="true" />}
            Guardar presupuesto
          </Button>
          <p className="text-sm text-muted-foreground">
            {items.length === 0 ? 'Agrega al menos un ítem para guardarlo.' : 'Hasta que lo guardes, no queda registrado.'}
          </p>
        </div>
      </div>
    </>
  );
}
