import { formatearRut, formatearTelefono, linkWhatsApp, type ClienteDetalle } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  Building2Icon,
  CarIcon,
  ChevronRightIcon,
  ClipboardListIcon,
  MessageCircleIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  UserRoundIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { VehiculoDialog } from '@/components/clientes/vehiculo-dialog';
import { Encabezado } from '@/components/encabezado';
import { FichaCargando, FichaError } from '@/components/estado-carga';
import { Patente } from '@/components/patente';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { clienteQuery } from '@/lib/clientes';
import { fechaHora } from '@/lib/formato';

export const Route = createFileRoute('/_app/clientes/$clienteId/')({
  validateSearch: z.object({ agregarVehiculo: z.boolean().optional().catch(undefined) }),
  loader: ({ context, params }) => context.queryClient.prefetchQuery(clienteQuery(params.clienteId)),
  component: FichaCliente,
});

function FichaCliente() {
  const { clienteId } = Route.useParams();
  const { data, isPending, isError, error } = useQuery(clienteQuery(clienteId));

  if (isPending) return <FichaCargando />;
  if (isError) return <FichaError error={error} volverA="/clientes" textoVolver="Volver a clientes" />;
  return <Ficha cliente={data} />;
}

function Ficha({ cliente: c }: { cliente: ClienteDetalle }) {
  const { agregarVehiculo } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [dialogo, setDialogo] = useState(false);

  // Recién creado el cliente se abre el diálogo para agregar su vehículo.
  useEffect(() => {
    if (agregarVehiculo) {
      setDialogo(true);
      void navigate({ search: {}, replace: true });
    }
  }, [agregarVehiculo, navigate]);

  const empresa = c.tipo === 'empresa';

  return (
    <>
      <Encabezado
        titulo={c.nombre}
        detalle={
          <Link to="/clientes" className="text-link hover:underline">
            ← Clientes y vehículos
          </Link>
        }
        acciones={
          <>
            <Button variant="outline" asChild>
              <a href={linkWhatsApp(c.telefono)} target="_blank" rel="noopener noreferrer">
                <MessageCircleIcon className="text-whatsapp" aria-hidden="true" /> WhatsApp
              </a>
            </Button>
            <Button variant="outline" asChild>
              <a href={`tel:+${c.telefono}`}>
                <PhoneIcon aria-hidden="true" /> Llamar
              </a>
            </Button>
            <Button variant="secondary" asChild>
              <Link to="/clientes/$clienteId/editar" params={{ clienteId: c.id }}>
                <PencilIcon aria-hidden="true" /> Editar
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section aria-labelledby="datos" className="flex flex-col gap-4 rounded-xl border border-sidebar-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 id="datos" className="font-heading text-lg font-semibold tracking-wide">
              Datos
            </h2>
            <Badge variant="secondary" className="gap-1.5">
              {empresa ? <Building2Icon aria-hidden="true" /> : <UserRoundIcon aria-hidden="true" />}
              {empresa ? 'Empresa' : 'Persona'}
            </Badge>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
            <Dato termino="Teléfono">{formatearTelefono(c.telefono)}</Dato>
            {empresa && <Dato termino="Contacto">{c.contactoNombre}</Dato>}
            <Dato termino="RUT">{c.rut && formatearRut(c.rut)}</Dato>
            <Dato termino="Correo">
              {c.email && (
                <a href={`mailto:${c.email}`} className="break-all text-link hover:underline">
                  {c.email}
                </a>
              )}
            </Dato>
            <Dato termino="Cliente desde">{fechaHora(c.createdAt).replace(/,.*$/, '')}</Dato>
          </dl>
          {c.notas && (
            <div className="rounded-lg bg-secondary p-3 text-sm whitespace-pre-line text-silver">{c.notas}</div>
          )}
        </section>

        <section aria-labelledby="vehiculos" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="vehiculos" className="font-heading text-lg font-semibold tracking-wide">
              Vehículos <span className="text-muted-foreground">({c.vehiculos.length})</span>
            </h2>
            <Button size="sm" onClick={() => setDialogo(true)}>
              <PlusIcon aria-hidden="true" /> Agregar
            </Button>
          </div>
          {c.vehiculos.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border py-8 text-center">
              <CarIcon className="size-7 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">Sin vehículos registrados.</p>
              <Button variant="outline" size="sm" onClick={() => setDialogo(true)}>
                Agregar el primero
              </Button>
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-sidebar-border">
              {c.vehiculos.map((v) => (
                <li key={v.id}>
                  <Link
                    to="/vehiculos/$vehiculoId"
                    params={{ vehiculoId: v.id }}
                    className="-mx-2 flex items-center gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-white/[0.03]"
                  >
                    <Patente valor={v.patente} className="w-24 text-lg" />
                    <span className="min-w-0 flex-1 truncate text-sm text-silver">
                      {v.marca} {v.modelo}
                      {v.anio && ` ${v.anio}`}
                    </span>
                    <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="flex items-center gap-3 rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">
        <ClipboardListIcon className="size-5 shrink-0" aria-hidden="true" />
        El historial de órdenes y pagos de este cliente aparecerá aquí cuando existan las órdenes de trabajo (Fase 3).
      </section>

      <VehiculoDialog open={dialogo} onOpenChange={setDialogo} clienteId={c.id} />
    </>
  );
}

function Dato({ termino, children }: { termino: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{termino}</dt>
      <dd className="min-w-0">{children || <span className="text-muted-foreground">—</span>}</dd>
    </>
  );
}
