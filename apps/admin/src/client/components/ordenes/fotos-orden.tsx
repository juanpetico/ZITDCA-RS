import type { Foto, OrdenDetalle, TipoFoto } from '@zitdcars/shared';
import { useSearch } from '@tanstack/react-router';
import { CameraIcon, ChevronLeftIcon, ChevronRightIcon, ImagePlusIcon, Loader2Icon, MonitorSmartphoneIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Opciones } from '@/components/opciones';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { mensajeDeError } from '@/lib/api';
import { fechaHora } from '@/lib/formato';
import { comprimirFoto } from '@/lib/imagen';
import { urlFoto, useBorrarFoto, useCambiarTipoFoto, useSubirFoto, type TipoFotoOrden } from '@/lib/ordenes';
import { cn } from '@/lib/utils';
import { FotosDesdeCelular } from './fotos-desde-celular';

const TIPOS: { valor: TipoFotoOrden; etiqueta: string; ayuda: string }[] = [
  { valor: 'recepcion', etiqueta: 'Recepción', ayuda: 'Cómo llegó el auto: carrocería, golpes y tablero con el kilometraje. Quedan solo para el taller.' },
  { valor: 'antes', etiqueta: 'Antes', ayuda: 'La pieza o zona antes de repararla. Van al informe de entrega del cliente.' },
  { valor: 'despues', etiqueta: 'Después', ayuda: 'El trabajo terminado. Van al informe de entrega junto con las de antes.' },
];
const NOMBRE: Record<TipoFoto, string> = { recepcion: 'Recepción', antes: 'Antes', despues: 'Después', respaldo: 'Respaldo' };
const ORDEN_GRUPOS: TipoFoto[] = ['recepcion', 'antes', 'despues', 'respaldo'];

/**
 * Fotos de la orden: tomar con la cámara o elegir de la galería, comprimir y subir.
 * Antes de subir se elige de qué momento son (recepción, antes o después); después se puede
 * cambiar desde el visor. Con `?fotos=1` en la URL (el QR "Desde el celular" del PC) la sección
 * se abre a la vista y destacada.
 */
export function FotosOrden({ orden }: { orden: OrdenDetalle }) {
  const desdeQr = useSearch({ strict: false, select: (s: Record<string, unknown>) => s.fotos !== undefined });
  const seccion = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!desdeQr) return;
    // Después de que el router deja la página arriba al navegar.
    const t = setTimeout(() => seccion.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
    return () => clearTimeout(t);
  }, [desdeQr]);

  const [tipo, setTipo] = useState<TipoFotoOrden>(
    orden.fotos.length === 0 ? 'recepcion' : orden.estado === 'listo' || orden.estado === 'entregado' ? 'despues' : 'antes',
  );
  const [subiendo, setSubiendo] = useState(0);
  const [abierta, setAbierta] = useState<string | null>(null);
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const subir = useSubirFoto(orden.id);
  const id = useId();

  // Agrupadas por momento; el visor recorre las fotos en este mismo orden.
  const grupos = ORDEN_GRUPOS.map((t) => ({ tipo: t, fotos: orden.fotos.filter((f) => f.tipo === t) })).filter((g) => g.fotos.length > 0);
  const ordenadas = grupos.flatMap((g) => g.fotos);
  const ayuda = TIPOS.find((t) => t.valor === tipo)!.ayuda;

  async function elegir(archivos: FileList | null) {
    const lista = [...(archivos ?? [])].filter((a) => a.type.startsWith('image/'));
    if (lista.length === 0) return;
    const momento = tipo;
    setSubiendo((n) => n + lista.length);
    // De a una: en el celular varias a la vez saturan la memoria y la red.
    for (const archivo of lista) {
      try {
        const { foto, miniatura } = await comprimirFoto(archivo);
        await subir.mutateAsync({ foto, miniatura, tipo: momento });
      } catch (e) {
        toast.error(e instanceof Error && e.name !== 'ApiError' ? 'No se pudo leer la foto.' : mensajeDeError(e));
      } finally {
        setSubiendo((n) => n - 1);
      }
    }
  }

  return (
    <section
      ref={seccion}
      aria-labelledby="fotos"
      className={cn(
        'flex scroll-mt-20 flex-col gap-4 rounded-xl border border-sidebar-border bg-card p-4 md:p-5',
        desdeQr && 'border-primary ring-2 ring-primary/30',
      )}
    >
      {desdeQr && (
        <p className="flex items-start gap-2 rounded-lg bg-primary/10 p-3 text-sm text-foreground">
          <MonitorSmartphoneIcon className="mt-0.5 size-4 shrink-0 text-link" aria-hidden="true" />
          Las fotos que subas aquí aparecen solas en el PC.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="fotos" className="font-heading text-lg font-semibold tracking-wide">
          Fotos <span className="text-muted-foreground">({orden.fotos.length})</span>
        </h2>
        {!desdeQr && <FotosDesdeCelular orden={orden} />}
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-sidebar-border p-3">
        <span id={`${id}-momento`} className="text-sm font-medium">
          ¿De qué momento son las fotos que vas a subir?
        </span>
        <Opciones<TipoFotoOrden>
          etiqueta="Momento de las próximas fotos"
          opciones={TIPOS.map((t) => ({ valor: t.valor, texto: t.etiqueta }))}
          valor={tipo}
          onCambio={setTipo}
        />
        <p className="text-xs text-muted-foreground">{ayuda}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button onClick={() => camara.current?.click()} disabled={subiendo > 0}>
            <CameraIcon aria-hidden="true" /> Tomar foto · {NOMBRE[tipo]}
          </Button>
          <Button variant="outline" onClick={() => galeria.current?.click()} disabled={subiendo > 0}>
            <ImagePlusIcon aria-hidden="true" /> Elegir de la galería
          </Button>
          {subiendo > 0 && (
            <span className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
              Subiendo {subiendo} {subiendo === 1 ? 'foto' : 'fotos'}…
            </span>
          )}
        </div>
        {/* capture abre la cámara trasera directo en el celular; en PC abre el selector de archivos. */}
        <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (void elegir(e.target.files), (e.target.value = ''))} />
        <input ref={galeria} type="file" accept="image/*" multiple hidden onChange={(e) => (void elegir(e.target.files), (e.target.value = ''))} />
      </div>

      {orden.fotos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          Sin fotos. Saca al menos las 4 esquinas del auto al recibirlo.
        </p>
      ) : (
        <>
          {grupos.map((g) => (
            <div key={g.tipo} className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {NOMBRE[g.tipo]} <span className="font-normal">({g.fotos.length})</span>
              </h3>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
                {g.fotos.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => setAbierta(f.id)}
                      className="group relative block aspect-[4/3] w-full overflow-hidden rounded-lg bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
                      aria-label={`Ver foto de ${NOMBRE[f.tipo].toLowerCase()} del ${fechaHora(f.createdAt)}`}
                    >
                      <img src={urlFoto(f.id, true)} alt="" loading="lazy" className="size-full object-cover transition-transform group-hover:scale-105" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Toca una foto para verla, cambiarla de momento o borrarla.</p>
        </>
      )}

      <Visor fotos={ordenadas} abierta={abierta} onCambiar={setAbierta} />
    </section>
  );
}

function Visor({ fotos, abierta, onCambiar }: { fotos: Foto[]; abierta: string | null; onCambiar(id: string | null): void }) {
  const borrar = useBorrarFoto();
  const cambiarTipo = useCambiarTipoFoto();
  const indice = abierta === null ? -1 : fotos.findIndex((f) => f.id === abierta);
  const foto = indice >= 0 ? fotos[indice] : null;
  const ir = (d: number) => indice >= 0 && onCambiar(fotos[(indice + d + fotos.length) % fotos.length]!.id);

  return (
    <Dialog open={foto != null} onOpenChange={(o) => !o && onCambiar(null)}>
      <DialogContent
        className="max-w-[min(96vw,1100px)] gap-3 p-3 sm:max-w-[min(96vw,1100px)]"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') ir(1);
          if (e.key === 'ArrowLeft') ir(-1);
        }}
      >
        {foto && (
          <>
            <DialogTitle className="sr-only">
              Foto {indice + 1} de {fotos.length}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {NOMBRE[foto.tipo]} · {fechaHora(foto.createdAt)} · {indice + 1} de {fotos.length}
            </DialogDescription>
            <div className="relative flex items-center justify-center overflow-hidden rounded-lg bg-black">
              <img src={urlFoto(foto.id)} alt={`Foto ${NOMBRE[foto.tipo].toLowerCase()}`} className="max-h-[65dvh] w-auto object-contain" />
              {fotos.length > 1 && (
                <>
                  <Button variant="secondary" size="icon" className="absolute left-2 opacity-80" onClick={() => ir(-1)} aria-label="Foto anterior">
                    <ChevronLeftIcon />
                  </Button>
                  <Button variant="secondary" size="icon" className="absolute right-2 opacity-80" onClick={() => ir(1)} aria-label="Foto siguiente">
                    <ChevronRightIcon />
                  </Button>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              {foto.tipo === 'respaldo' ? (
                <span className="text-sm text-muted-foreground">Respaldo de un presupuesto.</span>
              ) : (
                <div className="flex min-w-0 basis-full flex-col gap-2 sm:basis-auto sm:flex-1 sm:flex-row sm:items-center">
                  <span className="text-sm font-medium whitespace-nowrap">Esta foto es de:</span>
                  <Opciones<TipoFotoOrden>
                    etiqueta="Momento de esta foto"
                    className="w-full sm:w-auto sm:min-w-72"
                    opciones={TIPOS.map((t) => ({ valor: t.valor, texto: t.etiqueta, deshabilitado: cambiarTipo.isPending }))}
                    valor={foto.tipo}
                    onCambio={(tipo) =>
                      cambiarTipo.mutate(
                        { fotoId: foto.id, tipo },
                        { onSuccess: () => toast.success(`Foto movida a ${NOMBRE[tipo]}`), onError: (e) => toast.error(mensajeDeError(e)) },
                      )
                    }
                  />
                </div>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                disabled={borrar.isPending}
                onClick={() => {
                  if (!window.confirm('¿Borrar esta foto? No se puede deshacer.')) return;
                  const siguiente = fotos.length > 1 ? fotos[indice + 1 < fotos.length ? indice + 1 : indice - 1]!.id : null;
                  borrar.mutate(foto.id, {
                    onSuccess: () => {
                      toast.success('Foto borrada.');
                      onCambiar(siguiente);
                    },
                    onError: (e) => toast.error(mensajeDeError(e)),
                  });
                }}
              >
                <Trash2Icon aria-hidden="true" /> Borrar foto
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
