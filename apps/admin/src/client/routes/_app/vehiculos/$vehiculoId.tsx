import { formatearPatente, formatearTelefono, linkWhatsApp, type VehiculoDetalle } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  ArrowLeftRightIcon,
  Building2Icon,
  ChevronRightIcon,
  ClipboardListIcon,
  MessageCircleIcon,
  PencilIcon,
  Trash2Icon,
  UserRoundIcon,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { TraspasarDialog } from '@/components/clientes/traspasar-dialog';
import { VehiculoDialog } from '@/components/clientes/vehiculo-dialog';
import { FichaCargando, FichaError } from '@/components/estado-carga';
import { Patente } from '@/components/patente';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { mensajeDeError } from '@/lib/api';
import { useBorrarVehiculo, vehiculoQuery } from '@/lib/clientes';
import { fechaHora } from '@/lib/formato';

export const Route = createFileRoute('/_app/vehiculos/$vehiculoId')({
  loader: ({ context, params }) => context.queryClient.prefetchQuery(vehiculoQuery(params.vehiculoId)),
  component: FichaVehiculo,
});

function FichaVehiculo() {
  const { vehiculoId } = Route.useParams();
  const { data, isPending, isError, error } = useQuery(vehiculoQuery(vehiculoId));
  if (isPending) return <FichaCargando />;
  if (isError) return <FichaError error={error} volverA="/clientes" textoVolver="Volver a clientes y vehículos" />;
  return <Ficha vehiculo={data} />;
}

function Ficha({ vehiculo: v }: { vehiculo: VehiculoDetalle }) {
  const [editar, setEditar] = useState(false);
  const [traspasar, setTraspasar] = useState(false);
  const IconoCliente = v.cliente.tipo === 'empresa' ? Building2Icon : UserRoundIcon;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Link to="/clientes/$clienteId" params={{ clienteId: v.cliente.id }} className="text-[13px] text-link hover:underline">
            ← {v.cliente.nombre}
          </Link>
          <h1 className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <Patente valor={v.patente} grande className="text-4xl md:text-5xl" />
            <span className="text-lg text-silver">
              {v.marca} {v.modelo}
              {v.anio && ` ${v.anio}`}
            </span>
          </h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" onClick={() => setEditar(true)}>
            <PencilIcon aria-hidden="true" /> Editar
          </Button>
          <Button variant="outline" onClick={() => setTraspasar(true)}>
            <ArrowLeftRightIcon aria-hidden="true" /> Cambiar dueño
          </Button>
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex flex-col gap-6">
          <section aria-labelledby="dueno" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-5">
            <h2 id="dueno" className="font-heading text-lg font-semibold tracking-wide">
              Dueño
            </h2>
            <Link
              to="/clientes/$clienteId"
              params={{ clienteId: v.cliente.id }}
              className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-white/[0.03]"
            >
              <span className="flex size-9 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                <IconoCliente className="size-4" aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-semibold">{v.cliente.nombre}</span>
                <span className="text-[13px] text-muted-foreground">{formatearTelefono(v.cliente.telefono)}</span>
              </span>
              <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            </Link>
            <Button variant="outline" asChild className="self-start">
              <a href={linkWhatsApp(v.cliente.telefono)} target="_blank" rel="noopener noreferrer">
                <MessageCircleIcon className="text-whatsapp" aria-hidden="true" /> WhatsApp
              </a>
            </Button>
          </section>

          <section aria-labelledby="datos-vehiculo" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-5">
            <h2 id="datos-vehiculo" className="font-heading text-lg font-semibold tracking-wide">
              Datos
            </h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Marca</dt>
              <dd>{v.marca}</dd>
              <dt className="text-muted-foreground">Modelo</dt>
              <dd>{v.modelo}</dd>
              <dt className="text-muted-foreground">Año</dt>
              <dd>{v.anio ?? <span className="text-muted-foreground">—</span>}</dd>
              <dt className="text-muted-foreground">Registrado</dt>
              <dd>{fechaHora(v.createdAt)}</dd>
            </dl>
            {v.notas && <div className="rounded-lg bg-secondary p-3 text-sm whitespace-pre-line text-silver">{v.notas}</div>}
          </section>
        </div>

        <section aria-labelledby="historial" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-5">
          <h2 id="historial" className="font-heading text-lg font-semibold tracking-wide">
            Historial
          </h2>
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-10 text-center">
            <ClipboardListIcon className="size-7 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-semibold">Todavía no hay trabajos registrados</p>
            <p className="max-w-sm text-[13px] text-muted-foreground">
              Las órdenes de trabajo, kilometrajes y fotos de este vehículo aparecerán aquí (Fase 3).
            </p>
          </div>
        </section>
      </div>

      <BorrarVehiculo vehiculo={v} />

      <VehiculoDialog open={editar} onOpenChange={setEditar} clienteId={v.clienteId} vehiculo={v} />
      <TraspasarDialog open={traspasar} onOpenChange={setTraspasar} vehiculo={v} />
    </>
  );
}

function BorrarVehiculo({ vehiculo: v }: { vehiculo: VehiculoDetalle }) {
  const navigate = useNavigate();
  const borrar = useBorrarVehiculo();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" className="self-start text-destructive hover:text-destructive">
          <Trash2Icon aria-hidden="true" /> Borrar vehículo
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Borrar {formatearPatente(v.patente)}?</AlertDialogTitle>
          <AlertDialogDescription>
            Se borra definitivamente. Si el auto se vendió, mejor usa “Cambiar dueño” para conservar su historial.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={() =>
              borrar.mutate(v.id, {
                onSuccess: () => {
                  toast.success(`${formatearPatente(v.patente)} fue borrado.`);
                  void navigate({ to: '/clientes/$clienteId', params: { clienteId: v.cliente.id } });
                },
                onError: (e) => toast.error(mensajeDeError(e)),
              })
            }
          >
            Borrar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
