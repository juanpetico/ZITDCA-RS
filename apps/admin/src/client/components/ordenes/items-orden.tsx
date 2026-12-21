import { NOMBRE_TIPO_ITEM, formatearCLP, ordenItemInputSchema, type OrdenDetalle, type OrdenItemInput, type TipoItem } from '@zitdcars/shared';
import { CheckIcon, Loader2Icon, PencilIcon, PlusIcon, Trash2Icon, XIcon } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { erroresZod } from '@/components/campo';
import { InputNumero } from '@/components/input-numero';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiError, mensajeDeError } from '@/lib/api';
import { numeroAInput } from '@/lib/formato';
import { useGuardarItem, useQuitarItem } from '@/lib/ordenes';
import { cn } from '@/lib/utils';
import { IconoTipoItem } from './icono-tipo-item';

/** En el selector va "Ambos" para que quepan los tres en el celular; en el resto, el nombre completo. */
const TIPOS: { valor: TipoItem; texto: string; ejemplo: string }[] = [
  { valor: 'mano_obra', texto: 'Mano de obra', ejemplo: 'Ej: Cambio de pastillas delanteras' },
  { valor: 'repuesto', texto: 'Repuesto', ejemplo: 'Ej: Pastillas de freno Bosch' },
  { valor: 'mixto', texto: 'Ambos', ejemplo: 'Ej: Cambio de pastillas delanteras (incluye pastillas)' },
];

/** Subtotales por tipo, en este orden. */
const SUBTOTALES: { tipo: TipoItem; texto: string }[] = [
  { tipo: 'mano_obra', texto: 'Mano de obra' },
  { tipo: 'repuesto', texto: 'Repuestos' },
  { tipo: 'mixto', texto: 'Mano de obra y repuesto' },
];

/** Lo mínimo que necesita el editor: sirve para ítems de orden y de presupuesto. */
export interface ItemEditable {
  id: string;
  tipo: TipoItem;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  /** Solo presupuestos: null = sin decidir. */
  aprobado?: boolean | null;
}

/** Lo que usa el editor de una mutación: sirve una de React Query o una lista en memoria (presupuesto sin guardar). */
interface Accion<V> {
  isPending: boolean;
  mutate(v: V, opts?: { onSuccess?: () => void; onError?: (e: Error) => void }): void;
}
export type GuardarItem = Accion<OrdenItemInput & { itemId?: string }>;
export type QuitarItem = Accion<string>;

const subtotal = (items: ItemEditable[]) => Math.round(items.reduce((s, i) => s + i.cantidad * i.precioUnitario, 0));

/** Ítems de la orden con su total. Los presupuestos aprobados también suman aquí. */
export function ItemsOrden({ orden }: { orden: OrdenDetalle }) {
  return (
    <EditorItems
      titulo="Trabajos y repuestos"
      items={orden.items}
      total={orden.total}
      guardar={useGuardarItem(orden.id)}
      quitar={useQuitarItem(orden.id)}
      vacio="Sin ítems. Agrega la mano de obra y los repuestos a medida que se definen, o haz un presupuesto."
    />
  );
}

/**
 * Lista editable de mano de obra y repuestos con subtotales.
 * Sin `editable` es de solo lectura y muestra qué se aprobó (presupuestos ya respondidos).
 */
export function EditorItems({
  titulo,
  items,
  total,
  guardar,
  quitar,
  vacio,
  editable = true,
  pie,
}: {
  titulo: string;
  items: ItemEditable[];
  total: number;
  guardar: GuardarItem;
  quitar: QuitarItem;
  vacio: string;
  editable?: boolean;
  pie?: ReactNode;
}) {
  const [editando, setEditando] = useState<string | 'nuevo' | null>(null);
  // Desglose solo si hay más de un tipo: con uno solo, el total ya lo dice todo.
  const desglose = SUBTOTALES.map((t) => ({ ...t, items: items.filter((i) => i.tipo === t.tipo) })).filter((t) => t.items.length > 0);

  return (
    <section aria-labelledby="items" className="flex flex-col gap-3 rounded-xl border border-sidebar-border bg-card p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="items" className="font-heading text-lg font-semibold tracking-wide">
          {titulo}
        </h2>
        {editable && editando !== 'nuevo' && (
          <Button size="sm" onClick={() => setEditando('nuevo')}>
            <PlusIcon aria-hidden="true" /> Agregar
          </Button>
        )}
      </div>

      {items.length === 0 && editando !== 'nuevo' && (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{vacio}</p>
      )}

      {items.length > 0 && (
        <ul className="flex flex-col divide-y divide-sidebar-border">
          {items.map((i) =>
            editando === i.id ? (
              <li key={i.id} className="py-3">
                <FormularioItem guardar={guardar} item={i} onListo={() => setEditando(null)} />
              </li>
            ) : (
              <li key={i.id} className={cn('group flex items-center gap-3 py-2.5', i.aprobado === false && 'text-muted-foreground')}>
                <IconoTipoItem tipo={i.tipo} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cn('text-sm', i.aprobado === false && 'line-through')}>{i.descripcion}</span>
                  <span className="text-[13px] text-muted-foreground tabular-nums">
                    {i.cantidad.toLocaleString('es-CL')} × {formatearCLP(i.precioUnitario)}
                  </span>
                </span>
                {i.aprobado === true && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-ok">
                    <CheckIcon className="size-3.5" aria-hidden="true" /> Aprobado
                  </span>
                )}
                {i.aprobado === false && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold">
                    <XIcon className="size-3.5" aria-hidden="true" /> No aprobado
                  </span>
                )}
                <span className="text-sm font-semibold tabular-nums">{formatearCLP(Math.round(i.cantidad * i.precioUnitario))}</span>
                {editable && (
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
                )}
              </li>
            ),
          )}
        </ul>
      )}

      {editando === 'nuevo' && <FormularioItem guardar={guardar} onListo={() => setEditando(null)} />}

      {items.length > 0 && (
        <dl className="flex flex-col gap-1 border-t border-sidebar-border pt-3 text-sm">
          {desglose.length > 1 &&
            desglose.map((t) => (
              <div key={t.tipo} className="flex justify-between text-muted-foreground">
                <dt>{t.texto}</dt>
                <dd className="tabular-nums">{formatearCLP(subtotal(t.items))}</dd>
              </div>
            ))}
          <div className="flex justify-between text-base font-semibold">
            <dt>Total</dt>
            <dd className="font-heading text-xl tracking-wide tabular-nums">{formatearCLP(total)}</dd>
          </div>
          {pie}
        </dl>
      )}
    </section>
  );
}

function FormularioItem({ guardar, item, onListo }: { guardar: GuardarItem; item?: ItemEditable; onListo(): void }) {
  const id = useId();
  const [tipo, setTipo] = useState<TipoItem>(item?.tipo ?? 'mano_obra');
  const [descripcion, setDescripcion] = useState(item?.descripcion ?? '');
  const [cantidad, setCantidad] = useState(item ? numeroAInput(item.cantidad) : '1');
  const [precio, setPrecio] = useState(item ? numeroAInput(item.precioUnitario) : '');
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
      <div role="radiogroup" aria-label="Tipo de ítem" className="grid grid-cols-3 gap-1 rounded-lg bg-sidebar p-1">
        {TIPOS.map((t) => (
          <button
            key={t.valor}
            type="button"
            role="radio"
            aria-checked={tipo === t.valor}
            aria-label={NOMBRE_TIPO_ITEM[t.valor]}
            onClick={() => setTipo(t.valor)}
            className={cn(
              'h-9 rounded-md px-1 text-sm font-semibold transition-colors',
              tipo === t.valor ? 'bg-primary text-primary-foreground' : 'text-sidebar-foreground hover:bg-realce',
            )}
          >
            {t.texto}
          </button>
        ))}
      </div>
      {tipo === 'mixto' && (
        <p className="-mt-1 text-xs text-muted-foreground">Un solo precio que incluye la mano de obra y el repuesto.</p>
      )}
      <Input
        aria-label="Descripción"
        aria-invalid={errores.descripcion ? true : undefined}
        placeholder={TIPOS.find((t) => t.valor === tipo)!.ejemplo}
        value={descripcion}
        onChange={(e) => setDescripcion(e.target.value)}
        maxLength={200}
        autoFocus
      />
      <div className="grid grid-cols-[5.5rem_1fr] gap-2">
        <InputNumero
          aria-label="Cantidad"
          aria-invalid={errores.cantidad ? true : undefined}
          value={cantidad}
          onChange={setCantidad}
          decimales
          maxDigitos={5}
        />
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">$</span>
          <InputNumero
            id={`${id}-precio`}
            aria-label="Precio unitario"
            aria-invalid={errores.precioUnitario ? true : undefined}
            value={precio}
            onChange={setPrecio}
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
