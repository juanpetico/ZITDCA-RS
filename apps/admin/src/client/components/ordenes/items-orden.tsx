import { formatearCLP, ordenItemInputSchema, type OrdenDetalle, type OrdenItem, type TipoItem } from '@zitdcars/shared';
import { Loader2Icon, PencilIcon, PlusIcon, Trash2Icon, WrenchIcon, PackageIcon } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { erroresZod } from '@/components/campo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiError, mensajeDeError } from '@/lib/api';
import { useGuardarItem, useQuitarItem } from '@/lib/ordenes';
import { cn } from '@/lib/utils';

const NOMBRE_TIPO: Record<TipoItem, string> = { mano_obra: 'Mano de obra', repuesto: 'Repuesto' };

/** Ítems de la orden con su total. Los presupuestos (Fase 4) también llenarán esta lista. */
export function ItemsOrden({ orden }: { orden: OrdenDetalle }) {
  const [editando, setEditando] = useState<string | 'nuevo' | null>(null);
  const quitar = useQuitarItem(orden.id);
  const manoObra = orden.items.filter((i) => i.tipo === 'mano_obra');
  const repuestos = orden.items.filter((i) => i.tipo === 'repuesto');
  const subtotal = (items: OrdenItem[]) => Math.round(items.reduce((s, i) => s + i.cantidad * i.precioUnitario, 0));

  return (
    <section aria-labelledby="items" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="items" className="font-heading text-lg font-semibold tracking-wide">
          Trabajos y repuestos
        </h2>
        {editando !== 'nuevo' && (
          <Button size="sm" onClick={() => setEditando('nuevo')}>
            <PlusIcon aria-hidden="true" /> Agregar
          </Button>
        )}
      </div>

      {orden.items.length === 0 && editando !== 'nuevo' && (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          Sin ítems. Agrega la mano de obra y los repuestos a medida que se definen.
        </p>
      )}

      {orden.items.length > 0 && (
        <ul className="flex flex-col divide-y divide-sidebar-border">
          {orden.items.map((i) =>
            editando === i.id ? (
              <li key={i.id} className="py-3">
                <FormularioItem ordenId={orden.id} item={i} onListo={() => setEditando(null)} />
              </li>
            ) : (
              <li key={i.id} className="group flex items-center gap-3 py-2.5">
                {i.tipo === 'mano_obra' ? (
                  <WrenchIcon className="size-4 shrink-0 text-muted-foreground" aria-label="Mano de obra" />
                ) : (
                  <PackageIcon className="size-4 shrink-0 text-muted-foreground" aria-label="Repuesto" />
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm">{i.descripcion}</span>
                  <span className="text-[13px] text-muted-foreground tabular-nums">
                    {i.cantidad.toLocaleString('es-CL')} × {formatearCLP(i.precioUnitario)}
                  </span>
                </span>
                <span className="text-sm font-semibold tabular-nums">{formatearCLP(Math.round(i.cantidad * i.precioUnitario))}</span>
                <span className="flex">
                  <Button variant="ghost" size="icon" onClick={() => setEditando(i.id)} aria-label={`Editar ${i.descripcion}`}>
                    <PencilIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground hover:text-destructive"
                    disabled={quitar.isPending}
                    onClick={() => quitar.mutate(i.id, { onError: (e) => toast.error(mensajeDeError(e)) })}
                    aria-label={`Quitar ${i.descripcion}`}
                  >
                    <Trash2Icon />
                  </Button>
                </span>
              </li>
            ),
          )}
        </ul>
      )}

      {editando === 'nuevo' && <FormularioItem ordenId={orden.id} onListo={() => setEditando(null)} />}

      {orden.items.length > 0 && (
        <dl className="flex flex-col gap-1 border-t border-sidebar-border pt-3 text-sm">
          {manoObra.length > 0 && repuestos.length > 0 && (
            <>
              <div className="flex justify-between text-muted-foreground">
                <dt>Mano de obra</dt>
                <dd className="tabular-nums">{formatearCLP(subtotal(manoObra))}</dd>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <dt>Repuestos</dt>
                <dd className="tabular-nums">{formatearCLP(subtotal(repuestos))}</dd>
              </div>
            </>
          )}
          <div className="flex justify-between text-base font-semibold">
            <dt>Total</dt>
            <dd className="font-heading text-xl tracking-wide tabular-nums">{formatearCLP(orden.total)}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}

function FormularioItem({ ordenId, item, onListo }: { ordenId: string; item?: OrdenItem; onListo(): void }) {
  const id = useId();
  const guardar = useGuardarItem(ordenId);
  const [tipo, setTipo] = useState<TipoItem>(item?.tipo ?? 'mano_obra');
  const [descripcion, setDescripcion] = useState(item?.descripcion ?? '');
  const [cantidad, setCantidad] = useState(item ? String(item.cantidad).replace('.', ',') : '1');
  const [precio, setPrecio] = useState(item ? String(item.precioUnitario) : '');
  const [errores, setErrores] = useState<Record<string, string>>({});

  function enviar(e: FormEvent) {
    e.preventDefault();
    const datos = { tipo, descripcion, cantidad, precioUnitario: precio };
    const r = ordenItemInputSchema.safeParse(datos);
    if (!r.success) {
      setErrores(erroresZod(r.error.issues));
      return;
    }
    guardar.mutate(
      { ...datos, itemId: item?.id },
      {
        onSuccess: onListo,
        onError: (err) => (err instanceof ApiError && Object.keys(err.campos).length ? setErrores(err.campos) : toast.error(mensajeDeError(err))),
      },
    );
  }

  const error = Object.values(errores)[0];

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-3 rounded-lg bg-secondary p-3">
      <div role="radiogroup" aria-label="Tipo de ítem" className="grid grid-cols-2 gap-1 rounded-lg bg-sidebar p-1">
        {(['mano_obra', 'repuesto'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={tipo === t}
            onClick={() => setTipo(t)}
            className={cn(
              'h-9 rounded-md text-sm font-semibold transition-colors',
              tipo === t ? 'bg-primary text-primary-foreground' : 'text-sidebar-foreground hover:bg-white/5',
            )}
          >
            {NOMBRE_TIPO[t]}
          </button>
        ))}
      </div>
      <Input
        aria-label="Descripción"
        aria-invalid={errores.descripcion ? true : undefined}
        placeholder={tipo === 'mano_obra' ? 'Ej: Cambio de pastillas delanteras' : 'Ej: Pastillas de freno Bosch'}
        value={descripcion}
        onChange={(e) => setDescripcion(e.target.value)}
        maxLength={200}
        autoFocus
      />
      <div className="grid grid-cols-[5.5rem_1fr] gap-2">
        <Input
          aria-label="Cantidad"
          aria-invalid={errores.cantidad ? true : undefined}
          value={cantidad}
          onChange={(e) => setCantidad(e.target.value)}
          inputMode="decimal"
        />
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">$</span>
          <Input
            id={`${id}-precio`}
            aria-label="Precio unitario"
            aria-invalid={errores.precioUnitario ? true : undefined}
            value={precio}
            onChange={(e) => setPrecio(e.target.value)}
            inputMode="numeric"
            placeholder="Precio unitario"
            className="pl-7"
          />
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={guardar.isPending}>
          {guardar.isPending && <Loader2Icon className="animate-spin" aria-hidden="true" />}
          {item ? 'Guardar' : 'Agregar ítem'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onListo}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
