import type { Foto, OrdenDetalle, TipoFoto } from '@zitdcars/shared';
import { CameraIcon, ChevronLeftIcon, ChevronRightIcon, ImagePlusIcon, Loader2Icon, Trash2Icon } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { mensajeDeError } from '@/lib/api';
import { fechaHora } from '@/lib/formato';
import { comprimirFoto } from '@/lib/imagen';
import { urlFoto, useBorrarFoto, useSubirFoto } from '@/lib/ordenes';
import { cn } from '@/lib/utils';

const TIPOS: { valor: TipoFoto; etiqueta: string }[] = [
  { valor: 'recepcion', etiqueta: 'Recepción' },
  { valor: 'antes', etiqueta: 'Antes' },
  { valor: 'despues', etiqueta: 'Después' },
];
const NOMBRE: Record<TipoFoto, string> = { recepcion: 'Recepción', antes: 'Antes', despues: 'Después', respaldo: 'Respaldo' };

/** Fotos de la orden: tomar con la cámara o elegir de la galería, comprimir y subir. */
export function FotosOrden({ orden }: { orden: OrdenDetalle }) {
  const [tipo, setTipo] = useState<TipoFoto>(orden.fotos.length === 0 ? 'recepcion' : orden.estado === 'listo' ? 'despues' : 'antes');
  const [subiendo, setSubiendo] = useState(0);
  const [abierta, setAbierta] = useState<number | null>(null);
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const subir = useSubirFoto(orden.id);

  async function elegir(archivos: FileList | null) {
    const lista = [...(archivos ?? [])].filter((a) => a.type.startsWith('image/'));
    if (lista.length === 0) return;
    setSubiendo((n) => n + lista.length);
    // De a una: en el celular varias a la vez saturan la memoria y la red.
    for (const archivo of lista) {
      try {
        const { foto, miniatura } = await comprimirFoto(archivo);
        await subir.mutateAsync({ foto, miniatura, tipo });
      } catch (e) {
        toast.error(e instanceof Error && e.name !== 'ApiError' ? 'No se pudo leer la foto.' : mensajeDeError(e));
      } finally {
        setSubiendo((n) => n - 1);
      }
    }
  }

  return (
    <section aria-labelledby="fotos" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="fotos" className="font-heading text-lg font-semibold tracking-wide">
          Fotos <span className="text-muted-foreground">({orden.fotos.length})</span>
        </h2>
        <div role="radiogroup" aria-label="Tipo de las próximas fotos" className="flex gap-1 rounded-lg bg-sidebar p-1">
          {TIPOS.map((t) => (
            <button
              key={t.valor}
              type="button"
              role="radio"
              aria-checked={tipo === t.valor}
              onClick={() => setTipo(t.valor)}
              className={cn(
                'h-8 rounded-md px-3 text-xs font-semibold transition-colors',
                tipo === t.valor ? 'bg-primary text-primary-foreground' : 'text-sidebar-foreground hover:bg-white/5',
              )}
            >
              {t.etiqueta}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => camara.current?.click()} disabled={subiendo > 0}>
          <CameraIcon aria-hidden="true" /> Tomar foto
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
        {/* capture abre la cámara trasera directo en el celular; en PC abre el selector de archivos. */}
        <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (void elegir(e.target.files), (e.target.value = ''))} />
        <input ref={galeria} type="file" accept="image/*" multiple hidden onChange={(e) => (void elegir(e.target.files), (e.target.value = ''))} />
      </div>

      {orden.fotos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          Sin fotos. Saca al menos las 4 esquinas del auto al recibirlo.
        </p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
          {orden.fotos.map((f, i) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => setAbierta(i)}
                className="group relative block aspect-[4/3] w-full overflow-hidden rounded-lg bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={`Ver foto ${i + 1} (${NOMBRE[f.tipo]})`}
              >
                <img src={urlFoto(f.id, true)} alt="" loading="lazy" className="size-full object-cover transition-transform group-hover:scale-105" />
                <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold">{NOMBRE[f.tipo]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Visor fotos={orden.fotos} indice={abierta} onCambiar={setAbierta} />
    </section>
  );
}

function Visor({ fotos, indice, onCambiar }: { fotos: Foto[]; indice: number | null; onCambiar(i: number | null): void }) {
  const borrar = useBorrarFoto();
  const foto = indice === null ? null : fotos[indice];
  const ir = (d: number) => indice !== null && onCambiar((indice + d + fotos.length) % fotos.length);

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
            <DialogTitle className="sr-only">Foto {indice! + 1} de {fotos.length}</DialogTitle>
            <DialogDescription className="text-xs">
              {NOMBRE[foto.tipo]} · {fechaHora(foto.createdAt)} · {indice! + 1} de {fotos.length}
            </DialogDescription>
            <div className="relative flex items-center justify-center overflow-hidden rounded-lg bg-black">
              <img src={urlFoto(foto.id)} alt={`Foto ${NOMBRE[foto.tipo].toLowerCase()}`} className="max-h-[75dvh] w-auto object-contain" />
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
            <Button
              variant="ghost"
              size="sm"
              className="self-start text-destructive hover:text-destructive"
              disabled={borrar.isPending}
              onClick={() => {
                if (!window.confirm('¿Borrar esta foto? No se puede deshacer.')) return;
                borrar.mutate(foto.id, {
                  onSuccess: () => {
                    toast.success('Foto borrada.');
                    onCambiar(fotos.length > 1 ? Math.min(indice!, fotos.length - 2) : null);
                  },
                  onError: (e) => toast.error(mensajeDeError(e)),
                });
              }}
            >
              <Trash2Icon aria-hidden="true" /> Borrar foto
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
