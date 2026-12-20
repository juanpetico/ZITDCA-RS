import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { ClienteForm } from '@/components/clientes/cliente-form';
import { Encabezado } from '@/components/encabezado';
import { Button } from '@/components/ui/button';

export const Route = createFileRoute('/_app/clientes/nuevo')({
  component: NuevoCliente,
});

function NuevoCliente() {
  const navigate = useNavigate();
  return (
    <>
      <Encabezado
        titulo="Nuevo cliente"
        detalle={
          <Link to="/clientes" className="text-link hover:underline">
            ← Clientes y vehículos
          </Link>
        }
      />
      <section className="max-w-2xl rounded-xl border border-sidebar-border bg-card p-5 md:p-6">
        <ClienteForm
          onGuardado={(c) => {
            toast.success(`${c.nombre} quedó registrado. Ahora agrega su vehículo.`);
            // Al llegar a la ficha se abre directo el diálogo para agregar el vehículo.
            void navigate({ to: '/clientes/$clienteId', params: { clienteId: c.id }, search: { agregarVehiculo: true } });
          }}
          acciones={
            <Button variant="outline" asChild>
              <Link to="/clientes">Cancelar</Link>
            </Button>
          }
        />
      </section>
    </>
  );
}
