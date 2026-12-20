import type { OrdenDetalle } from '@zitdcars/shared';
import { Loader2Icon, SendIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { mensajeDeError } from '@/lib/api';
import { fechaHora } from '@/lib/formato';
import { useAgregarNota } from '@/lib/ordenes';
import { cn } from '@/lib/utils';

/** Bitácora: los cambios se registran solos; también se pueden escribir notas. */
export function Bitacora({ orden }: { orden: OrdenDetalle }) {
  const [texto, setTexto] = useState('');
  const agregar = useAgregarNota(orden.id);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    agregar.mutate(texto.trim(), { onSuccess: () => setTexto(''), onError: (err) => toast.error(mensajeDeError(err)) });
  }

  return (
    <section aria-labelledby="bitacora" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <h2 id="bitacora" className="font-heading text-lg font-semibold tracking-wide">
        Bitácora
      </h2>
      <form onSubmit={enviar} className="flex items-end gap-2">
        <Textarea
          aria-label="Nueva nota"
          placeholder="Escribe una nota (p. ej. “cliente autorizó por teléfono”)"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) enviar(e);
          }}
          rows={2}
          maxLength={2000}
          className="min-h-11"
        />
        <Button type="submit" size="icon" disabled={!texto.trim() || agregar.isPending} aria-label="Agregar nota">
          {agregar.isPending ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
        </Button>
      </form>
      <ol className="flex flex-col">
        {orden.eventos.map((e) => (
          <li key={e.id} className="relative flex gap-3 pb-3 pl-1 last:pb-0">
            <span
              aria-hidden="true"
              className={cn('mt-1.5 size-2 shrink-0 rounded-full', e.tipo === 'nota' ? 'bg-link' : e.tipo === 'estado' ? 'bg-primary' : 'bg-border')}
            />
            <div className="flex min-w-0 flex-col">
              <p className={cn('text-sm whitespace-pre-line', e.tipo === 'nota' ? 'text-foreground' : 'text-silver')}>{e.texto}</p>
              <time dateTime={e.createdAt} className="text-xs text-muted-foreground">
                {fechaHora(e.createdAt)}
              </time>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
