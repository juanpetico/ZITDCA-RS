import {
  NOMBRE_MEDIO,
  formatearCLP,
  type Decision,
  type Medio,
  type PresupuestoDetalle,
} from '@zitdcars/shared';
import { CameraIcon, CheckIcon, Loader2Icon, PenLineIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Campo } from '@/components/campo';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, mensajeDeError } from '@/lib/api';
import { comprimirFoto } from '@/lib/imagen';
import { useRegistrarDecision, useSubirRespaldo } from '@/lib/presupuestos';
import { cn } from '@/lib/utils';
import { Firma, type FirmaHandle } from './firma';

const DECISIONES: { valor: Decision; texto: string }[] = [
  { valor: 'aprobado', texto: 'Aprobó todo' },
  { valor: 'aprobado_parcial', texto: 'Aprobó una parte' },
  { valor: 'rechazado', texto: 'Rechazó' },
];
const MEDIOS: Exclude<Medio, 'link'>[] = ['presencial', 'llamada', 'whatsapp'];

/** "2026-12-20T18:45" en hora local, para <input type="datetime-local">. */
function ahoraLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function Opciones<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambio,
}: {
  etiqueta: string;
  opciones: { valor: T; texto: string }[];
  valor: T;
  onCambio(v: T): void;
}) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-sidebar p-1">
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={valor === o.valor}
          onClick={() => onCambio(o.valor)}
          className={cn(
            'min-h-9 rounded-md px-2 text-sm font-semibold transition-colors',
            valor === o.valor ? 'bg-primary text-primary-foreground' : 'text-sidebar-foreground hover:bg-white/5',
          )}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

/**
 * Respuesta del cliente que llegó por fuera del link (en persona, llamada o WhatsApp),
 * con respaldo opcional: foto del papel firmado o firma en pantalla.
 */
export function RegistrarDecision({ p, open, onOpenChange }: { p: PresupuestoDetalle; open: boolean; onOpenChange(a: boolean): void }) {
  const id = useId();
  const registrar = useRegistrarDecision(p.id);
  const subir = useSubirRespaldo(p.id);
  const [decision, setDecision] = useState<Decision>('aprobado');
  const [medio, setMedio] = useState<Exclude<Medio, 'link'>>('presencial');
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [fecha, setFecha] = useState(ahoraLocal);
  const [nota, setNota] = useState('');
  const [respaldo, setRespaldo] = useState<'ninguno' | 'foto' | 'firma'>('ninguno');
  const [foto, setFoto] = useState<File | null>(null);
  const [firmado, setFirmado] = useState(false);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const firma = useRef<FirmaHandle>(null);

  useEffect(() => {
    if (!open) return;
    setDecision('aprobado');
    setMedio('presencial');
    setElegidos(new Set(p.itemsDetalle.map((i) => i.id)));
    setFecha(ahoraLocal());
    setNota('');
    setRespaldo('ninguno');
    setFoto(null);
    setErrores({});
  }, [open, p.itemsDetalle]);

  const totalElegido = Math.round(
    p.itemsDetalle.filter((i) => elegidos.has(i.id)).reduce((s, i) => s + i.cantidad * i.precioUnitario, 0),
  );
  const ocupado = registrar.isPending || subir.isPending;

  async function enviar() {
    if (decision === 'aprobado_parcial' && elegidos.size === 0) {
      setErrores({ itemsAprobados: 'Elige al menos un ítem' });
      return;
    }
    // La imagen se prepara antes de registrar, para no dejar la decisión sin su respaldo por un error local.
    let imagen: Blob | null = null;
    try {
      if (respaldo === 'foto' && foto) imagen = (await comprimirFoto(foto)).foto;
      if (respaldo === 'firma') imagen = (await firma.current?.imagen()) ?? null;
    } catch {
      toast.error('No se pudo leer la imagen del respaldo.');
      return;
    }
    registrar.mutate(
      {
        decision,
        medio,
        itemsAprobados: decision === 'aprobado_parcial' ? [...elegidos] : [],
        fecha: fecha ? new Date(fecha).toISOString() : null,
        nota,
      },
      {
        onSuccess: (d) => {
          const aprobacion = d.aprobaciones[0];
          if (imagen && aprobacion) {
            subir.mutate(
              { aprobacionId: aprobacion.id, imagen },
              {
                onSuccess: () => toast.success('Respuesta registrada con su respaldo'),
                onError: (e) => toast.error(`Se registró la respuesta, pero no el respaldo: ${mensajeDeError(e)}`),
                onSettled: () => onOpenChange(false),
              },
            );
          } else {
            toast.success('Respuesta registrada');
            onOpenChange(false);
          }
        },
        onError: (e) => (e instanceof ApiError && Object.keys(e.campos).length ? setErrores(e.campos) : toast.error(mensajeDeError(e))),
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={(a) => !ocupado && onOpenChange(a)}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl tracking-wide">Registrar respuesta</DialogTitle>
          <DialogDescription>
            Si el cliente respondió en persona, por teléfono o por WhatsApp. Lo aprobado pasa a la orden
            {p.ordenNumero != null ? ' y esta queda En reparación.' : '.'}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void enviar();
          }}
        >
          <Opciones<Decision> etiqueta="Decisión" opciones={DECISIONES} valor={decision} onCambio={setDecision} />

          {decision === 'aprobado_parcial' && (
            <fieldset className="flex flex-col gap-1 rounded-lg bg-secondary p-2">
              <legend className="sr-only">Ítems aprobados</legend>
              {p.itemsDetalle.map((i) => {
                const marcado = elegidos.has(i.id);
                return (
                  <button
                    key={i.id}
                    type="button"
                    role="checkbox"
                    aria-checked={marcado}
                    onClick={() =>
                      setElegidos((prev) => {
                        const s = new Set(prev);
                        if (s.has(i.id)) s.delete(i.id);
                        else s.add(i.id);
                        return s;
                      })
                    }
                    className="flex min-h-11 items-center gap-3 rounded-md px-2 text-left hover:bg-white/5"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex size-5 shrink-0 items-center justify-center rounded border-2',
                        marcado ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
                      )}
                    >
                      {marcado && <CheckIcon className="size-3.5" />}
                    </span>
                    <span className="flex-1 text-sm">{i.descripcion}</span>
                    <span className="text-sm tabular-nums">{formatearCLP(Math.round(i.cantidad * i.precioUnitario))}</span>
                  </button>
                );
              })}
              <p className="px-2 pt-1 text-right text-sm font-semibold tabular-nums">Aprobado: {formatearCLP(totalElegido)}</p>
              {errores.itemsAprobados && <p className="px-2 text-sm text-destructive">{errores.itemsAprobados}</p>}
            </fieldset>
          )}

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">¿Cómo respondió?</span>
            <Opciones<Exclude<Medio, 'link'>> etiqueta="Medio" opciones={MEDIOS.map((m) => ({ valor: m, texto: NOMBRE_MEDIO[m] }))} valor={medio} onCambio={setMedio} />
          </div>

          <Campo id={`${id}-fecha`} label="Fecha y hora" error={errores.fecha}>
            <Input id={`${id}-fecha`} type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} className="[color-scheme:dark]" />
          </Campo>

          <Campo id={`${id}-nota`} label="Nota" opcional error={errores.nota}>
            <Textarea
              id={`${id}-nota`}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              rows={2}
              maxLength={1000}
              placeholder="Ej: lo de la suspensión lo ve el próximo mes"
            />
          </Campo>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">
              Respaldo <span className="font-normal text-muted-foreground">(opcional)</span>
            </span>
            <Opciones<'ninguno' | 'foto' | 'firma'>
              etiqueta="Respaldo"
              opciones={[
                { valor: 'ninguno' as const, texto: 'Sin respaldo' },
                { valor: 'foto' as const, texto: 'Foto del papel' },
                { valor: 'firma' as const, texto: 'Firma aquí' },
              ]}
              valor={respaldo}
              onCambio={setRespaldo}
            />
            {respaldo === 'foto' && (
              <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 text-sm text-silver hover:bg-white/5">
                <CameraIcon className="size-4" aria-hidden="true" />
                {foto ? foto.name : 'Tomar o elegir la foto del presupuesto firmado'}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
                />
              </label>
            )}
            {respaldo === 'firma' && (
              <>
                <Firma ref={firma} onCambio={setFirmado} />
                {!firmado && (
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <PenLineIcon className="size-3.5" aria-hidden="true" /> Sin firma no se guarda respaldo.
                  </p>
                )}
              </>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={ocupado}>
              Cancelar
            </Button>
            <Button type="submit" disabled={ocupado} variant={decision === 'rechazado' ? 'destructive' : 'default'}>
              {ocupado && <Loader2Icon className="animate-spin" aria-hidden="true" />}
              {decision === 'rechazado' ? 'Registrar rechazo' : 'Registrar aprobación'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
