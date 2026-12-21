import { linkWhatsApp, type EnlaceInformeInput } from '@zitdcars/shared';
import { CopyIcon, ExternalLinkIcon, Loader2Icon, MessageCircleIcon, SendIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { mensajeDeError } from '@/lib/api';
import { mensajeInforme, urlInforme, useCrearEnlaceInforme, type DatosMensaje } from '@/lib/informes';

/**
 * Genera el link /i/<token> y lo abre en WhatsApp con el mensaje escrito. El link no se guarda
 * (en la base queda su hash): para reenviarlo se genera otro.
 */
export function CompartirInforme({
  pedido,
  telefono,
  mensaje,
  textoBoton = 'Generar link para WhatsApp',
  deshabilitado,
}: {
  pedido: EnlaceInformeInput;
  /** Teléfono del cliente; sin él solo se puede copiar el link. */
  telefono: string | null | undefined;
  /** Datos para el mensaje; `undefined` mientras carga. */
  mensaje: DatosMensaje | undefined;
  textoBoton?: string;
  deshabilitado?: boolean;
}) {
  const crear = useCrearEnlaceInforme();
  const [enlace, setEnlace] = useState<{ url: string; expiraAt: string } | null>(null);
  const clave = JSON.stringify(pedido);

  // Si cambian los filtros u opciones, el link generado ya no corresponde a lo que se ve.
  useEffect(() => setEnlace(null), [clave]);

  function generar() {
    crear.mutate(pedido, {
      onSuccess: ({ token, expiraAt }) => setEnlace({ url: urlInforme(token), expiraAt }),
      onError: (e) => toast.error(mensajeDeError(e)),
    });
  }

  async function copiar() {
    if (!enlace) return;
    try {
      await navigator.clipboard.writeText(enlace.url);
      toast.success('Link copiado');
    } catch {
      toast.error('No se pudo copiar. Mantén presionado el link para copiarlo.');
    }
  }

  if (!enlace || !mensaje) {
    return (
      <Button onClick={generar} disabled={deshabilitado || crear.isPending || !mensaje} className="self-start">
        {crear.isPending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : <SendIcon aria-hidden="true" />}
        {textoBoton}
      </Button>
    );
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <a
        href={enlace.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-2 truncate rounded-lg bg-secondary px-3 py-2 font-mono text-xs text-link hover:underline"
      >
        <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{enlace.url}</span>
      </a>
      <div className="flex flex-wrap gap-2">
        {telefono && (
          <Button asChild className="bg-whatsapp text-black hover:bg-whatsapp/90">
            <a href={linkWhatsApp(telefono, mensajeInforme(mensaje, enlace.url, enlace.expiraAt))} target="_blank" rel="noopener noreferrer">
              <MessageCircleIcon aria-hidden="true" /> Abrir WhatsApp
            </a>
          </Button>
        )}
        <Button variant="outline" onClick={() => void copiar()}>
          <CopyIcon aria-hidden="true" /> Copiar link
        </Button>
      </div>
    </div>
  );
}
