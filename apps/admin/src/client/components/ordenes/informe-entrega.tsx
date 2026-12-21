import type { OrdenDetalle } from '@zitdcars/shared';
import { Link } from '@tanstack/react-router';
import { FileTextIcon, SendIcon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { CompartirInforme } from '@/components/informes/compartir-informe';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { mensajeDeError } from '@/lib/api';
import { fechaHora } from '@/lib/formato';
import { OPCIONES_POR_DEFECTO } from '@/lib/informes';
import { useCambiarOrden } from '@/lib/ordenes';

/**
 * Informe para el cliente al entregar el auto: la recomendación para la próxima visita
 * (se guarda sola al salir del campo), vista para imprimir y link por WhatsApp.
 */
export function InformeEntregaOrden({ orden: o }: { orden: OrdenDetalle }) {
  const id = useId();
  const cambiar = useCambiarOrden(o.id);
  const [texto, setTexto] = useState(o.proximaRevision ?? '');
  useEffect(() => setTexto(o.proximaRevision ?? ''), [o.proximaRevision]);
  const sucio = texto.trim() !== (o.proximaRevision ?? '');
  const enviado = o.eventos.filter((e) => e.tipo === 'informe').sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const alFinal = o.estado === 'listo' || o.estado === 'entregado';

  return (
    <section aria-labelledby={`${id}-titulo`} className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${id}-titulo`} className="font-heading text-lg font-semibold tracking-wide">
          Informe de entrega
        </h2>
        {enviado && (
          <span className="flex items-center gap-1 text-xs text-ok">
            <SendIcon className="size-3.5" aria-hidden="true" /> Enviado {fechaHora(enviado.createdAt)}
          </span>
        )}
      </div>
      {!alFinal && !enviado && (
        <p className="text-sm text-muted-foreground">Se manda al cliente cuando el auto esté listo: trabajos, fotos de antes y después y la próxima revisión.</p>
      )}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor={`${id}-proxima`} className="text-sm font-medium">
            Recomendación para la próxima visita
          </label>
          <span className="text-xs text-muted-foreground" role="status">
            {cambiar.isPending ? 'Guardando…' : sucio ? 'Sin guardar' : cambiar.isSuccess ? 'Guardado' : ''}
          </span>
        </div>
        <Textarea
          id={`${id}-proxima`}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => sucio && cambiar.mutate({ proximaRevision: texto.trim() || null }, { onError: (e) => toast.error(mensajeDeError(e)) })}
          rows={2}
          maxLength={500}
          placeholder="P. ej. Revisar pastillas de freno en unos 5.000 km"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" asChild>
          <Link to="/informes/entrega/$ordenId" params={{ ordenId: o.id }}>
            <FileTextIcon aria-hidden="true" /> Ver e imprimir
          </Link>
        </Button>
        <CompartirInforme
          pedido={{ tipo: 'entrega', ordenId: o.id, ...OPCIONES_POR_DEFECTO }}
          telefono={o.cliente.telefono}
          mensaje={{ tipo: 'entrega', cliente: o.cliente, numeroOrden: o.numero, vehiculos: [o.vehiculo] }}
          textoBoton={enviado ? 'Enviar de nuevo' : 'Enviar por WhatsApp'}
        />
      </div>
      {enviado && <p className="text-xs text-muted-foreground">Al enviarlo de nuevo, el link anterior deja de funcionar.</p>}
    </section>
  );
}
