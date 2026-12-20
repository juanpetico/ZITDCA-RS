import type { ClienteDetalle } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { Trash2Icon } from 'lucide-react';
import { toast } from 'sonner';
import { ClienteForm } from '@/components/clientes/cliente-form';
import { Encabezado } from '@/components/encabezado';
import { FichaCargando, FichaError } from '@/components/estado-carga';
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
import { clienteQuery, useBorrarCliente } from '@/lib/clientes';

export const Route = createFileRoute('/_app/clientes/$clienteId/editar')({
  loader: ({ context, params }) => context.queryClient.prefetchQuery(clienteQuery(params.clienteId)),
  component: EditarCliente,
});

function EditarCliente() {
  const { clienteId } = Route.useParams();
  const { data, isPending, isError, error } = useQuery(clienteQuery(clienteId));
  if (isPending) return <FichaCargando />;
  if (isError) return <FichaError error={error} volverA="/clientes" textoVolver="Volver a clientes" />;
  return <Edicion cliente={data} />;
}

function Edicion({ cliente }: { cliente: ClienteDetalle }) {
  const navigate = useNavigate();
  const volver = () => navigate({ to: '/clientes/$clienteId', params: { clienteId: cliente.id } });

  return (
    <>
      <Encabezado
        titulo="Editar cliente"
        detalle={
          <Link to="/clientes/$clienteId" params={{ clienteId: cliente.id }} className="text-link hover:underline">
            ← {cliente.nombre}
          </Link>
        }
      />
      <section className="max-w-2xl rounded-xl border border-sidebar-border bg-card p-5 md:p-6">
        <ClienteForm
          cliente={cliente}
          onGuardado={() => {
            toast.success('Cambios guardados.');
            void volver();
          }}
          acciones={
            <Button variant="outline" type="button" onClick={() => void volver()}>
              Cancelar
            </Button>
          }
        />
      </section>
      <BorrarCliente cliente={cliente} />
    </>
  );
}

function BorrarCliente({ cliente }: { cliente: ClienteDetalle }) {
  const navigate = useNavigate();
  const borrar = useBorrarCliente();
  const conVehiculos = cliente.vehiculos.length > 0;

  return (
    <section className="flex max-w-2xl flex-col gap-3 rounded-xl border border-destructive/30 p-5">
      <h2 className="font-heading text-lg font-semibold tracking-wide">Borrar cliente</h2>
      <p className="text-sm text-muted-foreground">
        {conVehiculos
          ? `Tiene ${cliente.vehiculos.length} ${cliente.vehiculos.length === 1 ? 'vehículo' : 'vehículos'}. Para borrarlo, primero traspasa o borra sus vehículos desde su ficha.`
          : 'Se borra definitivamente. Úsalo solo para registros creados por error.'}
      </p>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive" className="self-start" disabled={conVehiculos || borrar.isPending}>
            <Trash2Icon aria-hidden="true" /> Borrar cliente
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar a {cliente.nombre}?</AlertDialogTitle>
            <AlertDialogDescription>Esta acción no se puede deshacer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() =>
                borrar.mutate(cliente.id, {
                  onSuccess: () => {
                    toast.success(`${cliente.nombre} fue borrado.`);
                    void navigate({ to: '/clientes' });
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
    </section>
  );
}
