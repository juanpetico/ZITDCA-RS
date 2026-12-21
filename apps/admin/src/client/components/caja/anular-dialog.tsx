import { Loader2Icon } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Campo } from '@/components/campo';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, mensajeDeError } from '@/lib/api';

/** Pide el motivo y anula (un movimiento o un cierre). Nada de caja se borra. */
export function AnularDialog({
  open,
  onOpenChange,
  titulo,
  descripcion,
  boton = 'Anular',
  anular,
}: {
  open: boolean;
  onOpenChange(a: boolean): void;
  titulo: string;
  descripcion: ReactNode;
  boton?: string;
  anular(motivo: string): Promise<unknown>;
}) {
  const id = useId();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string>();
  const [pendiente, setPendiente] = useState(false);

  useEffect(() => {
    if (open) {
      setMotivo('');
      setError(undefined);
    }
  }, [open]);

  async function enviar() {
    if (motivo.trim().length < 3) {
      setError('Escribe el motivo');
      return;
    }
    setPendiente(true);
    try {
      await anular(motivo.trim());
      onOpenChange(false);
    } catch (e) {
      if (e instanceof ApiError && e.campos.motivo) setError(e.campos.motivo);
      else toast.error(mensajeDeError(e));
    } finally {
      setPendiente(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(a) => !pendiente && onOpenChange(a)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl tracking-wide">{titulo}</DialogTitle>
          <DialogDescription>{descripcion}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void enviar();
          }}
        >
          <Campo id={`${id}-motivo`} label="Motivo" error={error}>
            <Textarea
              id={`${id}-motivo`}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="Ej: se registró dos veces"
              autoFocus
            />
          </Campo>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pendiente}>
              Volver
            </Button>
            <Button type="submit" variant="destructive" disabled={pendiente}>
              {pendiente && <Loader2Icon className="animate-spin" aria-hidden="true" />}
              {boton}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
