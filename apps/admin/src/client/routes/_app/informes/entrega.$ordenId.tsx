import { formatearNumeroOrden, type OpcionesInforme as Opciones } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { ArrowLeftIcon, Loader2Icon, PrinterIcon } from 'lucide-react';
import { useState } from 'react';
import { Encabezado } from '@/components/encabezado';
import { CompartirInforme } from '@/components/informes/compartir-informe';
import { DocumentoInforme } from '@/components/informes/documento-informe';
import { OpcionesInforme } from '@/components/informes/opciones-informe';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { mensajeDeError } from '@/lib/api';
import { OPCIONES_POR_DEFECTO, datosMensaje, entregaQuery } from '@/lib/informes';
import { urlFoto } from '@/lib/ordenes';

/** Informe de entrega de una orden: vista previa, imprimir/PDF y link para WhatsApp. */
export const Route = createFileRoute('/_app/informes/entrega/$ordenId')({
  component: InformeEntrega,
});

function InformeEntrega() {
  const { ordenId } = Route.useParams();
  const [opciones, setOpciones] = useState<Opciones>(OPCIONES_POR_DEFECTO);
  const { data, isPending, isError, error, isFetching } = useQuery(entregaQuery(ordenId, opciones));
  const orden = data?.ordenes[0];

  return (
    <>
      <div className="flex flex-col gap-2 print:hidden">
        <Link
          to="/ordenes/$ordenId"
          params={{ ordenId }}
          className="flex items-center gap-1.5 self-start text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" aria-hidden="true" /> Volver a la orden
        </Link>
        <Encabezado
          titulo="Informe de entrega"
          detalle={orden ? `${formatearNumeroOrden(orden.numero)} · ${orden.vehiculo.marca} ${orden.vehiculo.modelo}` : 'Para el cliente al entregar el vehículo'}
        />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="grid items-start gap-5 rounded-xl md:grid-cols-2 xl:flex xl:flex-col border border-sidebar-border bg-card p-4 md:p-5 xl:sticky xl:top-6 print:hidden">
          <OpcionesInforme opciones={opciones} onCambio={setOpciones} />
          <div className="flex flex-col gap-2 border-t border-sidebar-border pt-4">
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => window.print()} disabled={!data}>
                <PrinterIcon aria-hidden="true" /> Imprimir o PDF
              </Button>
              {isFetching && <Loader2Icon className="size-4 animate-spin text-muted-foreground" aria-label="Actualizando" />}
            </div>
            <CompartirInforme pedido={{ tipo: 'entrega', ordenId, ...opciones }} telefono={data?.cliente.telefono}
              mensaje={data && datosMensaje(data)}
              textoBoton="Enviar por WhatsApp"
            />
            <p className="text-xs text-muted-foreground">
              El link dura 30 días y queda en la bitácora. Si generas otro, el anterior deja de funcionar.
            </p>
          </div>
          {orden && !orden.proximaRevision && (
            <p className="rounded-lg bg-warn/10 p-3 text-xs text-warn">
              Falta la recomendación para la próxima visita. Escríbela en la tarjeta «Informe de entrega» de la orden.
            </p>
          )}
        </aside>
        <div className="min-w-0">
          {isPending && <Skeleton className="h-[480px] w-full rounded-xl" />}
          {isError && <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{mensajeDeError(error)}</p>}
          {data && <DocumentoInforme informe={data} urlFoto={urlFoto} />}
        </div>
      </div>
    </>
  );
}
