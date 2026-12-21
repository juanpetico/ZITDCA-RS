import { formatearNumeroOrden, type OrdenDetalle } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Loader2Icon, SmartphoneIcon, TriangleAlertIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Patente } from '@/components/patente';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ordenQuery } from '@/lib/ordenes';

/** Cada cuánto el PC revisa si llegaron fotos, y cuánto sigue revisando después de cerrar el QR. */
const INTERVALO = 3000;
const SEGUIR_DESPUES = 2 * 60 * 1000;

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Link que abre el celular. Es el link normal del admin (usa la sesión del celular; si no tiene,
 * pasa por el login y vuelve). Si el PC abrió el admin como localhost, en desarrollo se usa la IP
 * del PC en la red local para que el celular pueda llegar.
 */
export function urlSubirFotos(ordenId: string): { url: string; local: boolean } {
  const { protocol, hostname, port, origin } = window.location;
  const local = LOCAL.has(hostname);
  const base = local && __IP_LAN__ ? `${protocol}//${__IP_LAN__}${port ? `:${port}` : ''}` : origin;
  return { url: `${base}/ordenes/${encodeURIComponent(ordenId)}?fotos=1`, local: local && !__IP_LAN__ };
}

/**
 * Botón "Desde el celular" (pensado para el PC): muestra un QR que abre la orden en la subida de
 * fotos. Mientras está abierto, y 2 minutos después, consulta la orden cada 3 s; cuando llegan
 * fotos nuevas avisa y cierra el QR.
 */
export function FotosDesdeCelular({ orden }: { orden: OrdenDetalle }) {
  const [abierto, setAbierto] = useState(false);
  const [escucharHasta, setEscucharHasta] = useState(0);
  const cantidad = useRef(orden.fotos.length);
  const escuchando = abierto || escucharHasta > Date.now();

  // Consulta periódica mientras se esperan fotos. Comparte caché con la ficha, así que la grilla se actualiza sola.
  const { data } = useQuery({ ...ordenQuery(orden.id), refetchInterval: escuchando ? INTERVALO : false, refetchIntervalInBackground: true });

  useEffect(() => {
    if (!escucharHasta) return;
    const t = setTimeout(() => setEscucharHasta(0), Math.max(0, escucharHasta - Date.now()));
    return () => clearTimeout(t);
  }, [escucharHasta]);

  useEffect(() => {
    const n = data?.fotos.length ?? cantidad.current;
    const nuevas = n - cantidad.current;
    cantidad.current = n;
    if (nuevas <= 0 || !escuchando) return;
    toast.success(nuevas === 1 ? 'Llegó 1 foto nueva' : `Llegaron ${nuevas} fotos nuevas`);
    if (abierto) {
      setAbierto(false);
      setEscucharHasta(Date.now() + SEGUIR_DESPUES);
    }
  }, [data?.fotos.length, escuchando, abierto]);

  return (
    <>
      <Button variant="outline" onClick={() => setAbierto(true)} className="hidden md:inline-flex">
        <SmartphoneIcon aria-hidden="true" /> Desde el celular
      </Button>
      <Dialog
        open={abierto}
        onOpenChange={(a) => {
          setAbierto(a);
          // Al cerrar sin que lleguen fotos, se sigue revisando un rato por si el celular aún está subiendo.
          if (!a) setEscucharHasta(Date.now() + SEGUIR_DESPUES);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Subir fotos desde el celular</DialogTitle>
            <DialogDescription>
              Escanea el código con la cámara del celular. Abre esta orden lista para sacar fotos; aparecen aquí solas.
            </DialogDescription>
          </DialogHeader>
          <CodigoQr ordenId={orden.id} />
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{formatearNumeroOrden(orden.numero)}</span>
            <Patente valor={orden.vehiculo.patente} />
          </div>
          <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground" role="status">
            <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" /> Esperando fotos…
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CodigoQr({ ordenId }: { ordenId: string }) {
  const { url, local } = urlSubirFotos(ordenId);
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vivo = true;
    // La librería se carga recién al abrir el QR.
    import('qrcode')
      .then((qr) => qr.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } }))
      .then((s) => vivo && setSvg(s))
      .catch(() => vivo && setError(true));
    return () => {
      vivo = false;
    };
  }, [url]);

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex size-60 items-center justify-center rounded-xl bg-white p-2">
        {svg ? (
          // SVG generado localmente por la librería a partir de nuestro propio link (sin datos externos).
          <div className="size-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label="Código QR para abrir la orden en el celular" />
        ) : error ? (
          <span className="px-4 text-center text-sm text-zinc-600">No se pudo generar el código. Abre el link a mano.</span>
        ) : (
          <Loader2Icon className="size-6 animate-spin text-zinc-400" aria-hidden="true" />
        )}
      </div>
      <a href={url} target="_blank" rel="noopener noreferrer" className="max-w-full truncate font-mono text-xs text-link hover:underline">
        {url}
      </a>
      {local && (
        <p className="flex items-start gap-2 rounded-lg bg-warn/10 p-3 text-xs text-warn">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Abriste el admin como «localhost», que el celular no puede abrir. Entra en el PC con la IP de la red local para que el código funcione.
        </p>
      )}
    </div>
  );
}
