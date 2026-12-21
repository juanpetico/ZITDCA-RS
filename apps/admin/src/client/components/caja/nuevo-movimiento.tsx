import {
  CATEGORIAS_CON_ORDEN,
  CATEGORIAS_POR_TIPO,
  MEDIOS_PAGO,
  NOMBRE_ESTADO,
  NOMBRE_MEDIO_PAGO,
  formatearCLP,
  formatearNumeroOrden,
  type CategoriaMovimiento,
  type EstadoOrden,
  type MedioPago,
  type TipoMovimiento,
} from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Loader2Icon, SearchIcon, XIcon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { Campo } from '@/components/campo';
import { Opciones } from '@/components/opciones';
import { Patente } from '@/components/patente';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useDebounced } from '@/hooks/use-debounced';
import { ApiError, mensajeDeError } from '@/lib/api';
import { cuentaOrdenQuery, porCobrarQuery, useRegistrarMovimiento } from '@/lib/caja';
import { ahoraLocal, formatearMontoInput } from '@/lib/formato';
import { ordenesQuery } from '@/lib/ordenes';

/** Orden a la que se carga el movimiento. */
export interface OrdenElegida {
  id: string;
  numero: number;
  patente: string;
  cliente: string;
}

const TEXTO_CATEGORIA: Record<CategoriaMovimiento, string> = {
  pago_ot: 'Pago total',
  abono: 'Abono',
  repuesto_ot: 'Para una orden',
  repuesto_stock: 'Para stock',
  otro: 'Otro',
};

const AYUDA_CATEGORIA: Partial<Record<CategoriaMovimiento, string>> = {
  pago_ot: 'El cliente paga lo que falta de la orden.',
  abono: 'Un pago parcial: el resto queda pendiente.',
  repuesto_ot: 'Repuesto comprado para el auto de una orden.',
  repuesto_stock: 'Repuestos o insumos para tener en el taller.',
};

type Opcion = OrdenElegida & { estado: EstadoOrden; saldo?: number };

/**
 * Busca una orden por patente, cliente o número. Sin texto muestra, para un ingreso, las que
 * tienen saldo pendiente (también las ya entregadas); para un gasto, las activas.
 */
function ElegirOrden({ onElegir, error, paraCobrar }: { onElegir(o: OrdenElegida): void; error?: string; paraCobrar: boolean }) {
  const id = useId();
  const [texto, setTexto] = useState('');
  const q = useDebounced(texto.trim());
  const usarPorCobrar = paraCobrar && !q;
  const busqueda = useQuery({ ...ordenesQuery(q ? { estado: 'todas', q } : { estado: 'activas' }), enabled: !usarPorCobrar });
  const cobrar = useQuery({ ...porCobrarQuery, enabled: usarPorCobrar });
  const { data, isFetching } = usarPorCobrar ? cobrar : busqueda;
  const ordenes: Opcion[] = (
    usarPorCobrar
      ? (cobrar.data?.ordenes ?? []).map((o) => ({ id: o.id, numero: o.numero, patente: o.patente, cliente: o.cliente, estado: o.estado, saldo: o.saldo }))
      : (busqueda.data?.ordenes ?? []).map((o) => ({ id: o.id, numero: o.numero, patente: o.vehiculo.patente, cliente: o.cliente.nombre, estado: o.estado }))
  )
    .filter((o) => o.estado !== 'cancelada')
    .slice(0, 6);

  return (
    <Campo id={`${id}-buscar`} label="Orden" error={error}>
      <div className="flex flex-col gap-2">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            id={`${id}-buscar`}
            type="search"
            placeholder="Patente, cliente o número (OT-12)"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="pl-9"
          />
          {isFetching && (
            <Loader2Icon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />
          )}
        </div>
        <ul className="flex flex-col overflow-hidden rounded-lg border border-sidebar-border">
          {ordenes.map((o) => (
            <li key={o.id} className="border-b border-sidebar-border last:border-b-0">
              <button
                type="button"
                onClick={() => onElegir({ id: o.id, numero: o.numero, patente: o.patente, cliente: o.cliente })}
                className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-white/5"
              >
                <span className="font-heading font-semibold tracking-wide">{formatearNumeroOrden(o.numero)}</span>
                <Patente valor={o.patente} />
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{o.cliente}</span>
                {o.saldo !== undefined ? (
                  <span className="text-xs font-semibold text-warn tabular-nums">{formatearCLP(o.saldo)}</span>
                ) : (
                  <span className="text-xs text-muted-foreground">{NOMBRE_ESTADO[o.estado]}</span>
                )}
              </button>
            </li>
          ))}
          {data && ordenes.length === 0 && (
            <li className="px-3 py-3 text-sm text-muted-foreground">
              {q ? `Sin órdenes para “${q}”.` : usarPorCobrar ? 'Ninguna orden tiene saldo pendiente. Busca otra.' : 'No hay órdenes activas. Busca una anterior.'}
            </li>
          )}
        </ul>
      </div>
    </Campo>
  );
}

/**
 * Registrar un ingreso o un gasto. Con `orden` queda fijo a esa orden (desde su ficha o desde
 * "Por cobrar"); sin ella se elige el tipo, la categoría y, si corresponde, la orden.
 */
export function NuevoMovimiento({
  open,
  onOpenChange,
  tipoInicial = 'ingreso',
  orden,
  totalOrden,
}: {
  open: boolean;
  onOpenChange(a: boolean): void;
  tipoInicial?: TipoMovimiento;
  orden?: OrdenElegida;
  /** Total de la orden fija, para calcular el saldo sin esperar la cuenta. */
  totalOrden?: number;
}) {
  const id = useId();
  const registrar = useRegistrarMovimiento();
  const [tipo, setTipo] = useState<TipoMovimiento>(tipoInicial);
  const [categoria, setCategoria] = useState<CategoriaMovimiento>(orden ? (tipoInicial === 'ingreso' ? 'pago_ot' : 'repuesto_ot') : tipoInicial === 'ingreso' ? 'pago_ot' : 'repuesto_stock');
  const [elegida, setElegida] = useState<OrdenElegida | null>(orden ?? null);
  const [monto, setMonto] = useState('');
  const [medio, setMedio] = useState<MedioPago>('efectivo');
  const [concepto, setConcepto] = useState('');
  const [fecha, setFecha] = useState(ahoraLocal);
  const [errores, setErrores] = useState<Record<string, string>>({});

  const conOrden = CATEGORIAS_CON_ORDEN.includes(categoria);
  const { data: cuenta } = useQuery({ ...cuentaOrdenQuery(elegida?.id ?? ''), enabled: open && conOrden && !!elegida });
  const total = orden && totalOrden !== undefined ? totalOrden : cuenta?.total;
  const saldo = total !== undefined && cuenta ? total - cuenta.pagado : undefined;

  useEffect(() => {
    if (!open) return;
    setTipo(tipoInicial);
    setCategoria(orden ? (tipoInicial === 'ingreso' ? 'pago_ot' : 'repuesto_ot') : tipoInicial === 'ingreso' ? 'pago_ot' : 'repuesto_stock');
    setElegida(orden ?? null);
    setMonto('');
    setMedio('efectivo');
    setConcepto('');
    setFecha(ahoraLocal());
    setErrores({});
    // Solo al abrir: `orden` puede ser un objeto nuevo en cada render del padre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tipoInicial, orden?.id]);

  // "Pago total" propone el saldo pendiente.
  useEffect(() => {
    if (open && categoria === 'pago_ot' && saldo !== undefined && saldo > 0) setMonto(saldo.toLocaleString('es-CL'));
  }, [open, categoria, saldo]);

  function cambiarTipo(t: TipoMovimiento) {
    setTipo(t);
    const nueva = orden ? (t === 'ingreso' ? 'pago_ot' : 'repuesto_ot') : t === 'ingreso' ? 'pago_ot' : 'repuesto_stock';
    setCategoria(nueva);
    setMonto('');
    setErrores({});
  }

  const categorias = CATEGORIAS_POR_TIPO[tipo].filter((k) => !orden || CATEGORIAS_CON_ORDEN.includes(k));

  function enviar() {
    registrar.mutate(
      {
        tipo,
        categoria,
        monto,
        medio,
        ordenId: conOrden ? (elegida?.id ?? null) : null,
        concepto,
        fecha: fecha ? new Date(fecha).toISOString() : null,
      },
      {
        onSuccess: (m) => {
          toast.success(`${m.tipo === 'ingreso' ? 'Ingreso' : 'Gasto'} de ${formatearCLP(m.monto)} registrado`);
          onOpenChange(false);
        },
        onError: (e) => (e instanceof ApiError && Object.keys(e.campos).length ? setErrores(e.campos) : toast.error(mensajeDeError(e))),
      },
    );
  }

  const montoNumero = Number(monto.replace(/\D/g, '')) || 0;
  const excede = tipo === 'ingreso' && conOrden && saldo !== undefined && montoNumero > saldo;

  return (
    <Dialog open={open} onOpenChange={(a) => !registrar.isPending && onOpenChange(a)}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl tracking-wide">
            {orden ? (tipo === 'ingreso' ? 'Registrar pago' : 'Cargar gasto') : tipo === 'ingreso' ? 'Nuevo ingreso' : 'Nuevo gasto'}
          </DialogTitle>
          <DialogDescription>
            {orden
              ? `${formatearNumeroOrden(orden.numero)} · ${orden.cliente}`
              : 'Queda en el historial de caja. Si te equivocas, se anula con un motivo; nunca se borra.'}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex min-w-0 flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            enviar();
          }}
        >
          {!orden && (
            <Opciones<TipoMovimiento>
              etiqueta="Tipo de movimiento"
              opciones={[
                { valor: 'ingreso', texto: 'Ingreso' },
                { valor: 'gasto', texto: 'Gasto' },
              ]}
              valor={tipo}
              onCambio={cambiarTipo}
            />
          )}

          {categorias.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <Opciones<CategoriaMovimiento>
                etiqueta="Categoría"
                opciones={categorias.map((k) => ({ valor: k, texto: TEXTO_CATEGORIA[k] }))}
                valor={categoria}
                onCambio={(k) => {
                  setCategoria(k);
                  if (k !== 'pago_ot') setMonto('');
                }}
              />
              {AYUDA_CATEGORIA[categoria] && <p className="text-xs text-muted-foreground">{AYUDA_CATEGORIA[categoria]}</p>}
              {errores.categoria && <p className="text-sm text-destructive">{errores.categoria}</p>}
            </div>
          )}

          {conOrden && !orden && (
            elegida ? (
              <div className="flex items-center gap-3 rounded-lg bg-secondary px-3 py-2 text-sm">
                <span className="font-heading font-semibold tracking-wide">{formatearNumeroOrden(elegida.numero)}</span>
                <Patente valor={elegida.patente} />
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{elegida.cliente}</span>
                <Button type="button" size="icon-sm" variant="ghost" aria-label="Cambiar la orden" onClick={() => setElegida(null)}>
                  <XIcon aria-hidden="true" />
                </Button>
              </div>
            ) : (
              <ElegirOrden onElegir={setElegida} error={errores.ordenId} paraCobrar={tipo === 'ingreso'} />
            )
          )}

          {conOrden && elegida && tipo === 'ingreso' && cuenta && total !== undefined && (
            <dl className="grid grid-cols-3 gap-2 rounded-lg bg-secondary p-3 text-center text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Total</dt>
                <dd className="font-semibold tabular-nums">{formatearCLP(total)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Pagado</dt>
                <dd className="font-semibold tabular-nums">{formatearCLP(cuenta.pagado)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Saldo</dt>
                <dd className="font-semibold text-warn tabular-nums">{formatearCLP(saldo ?? 0)}</dd>
              </div>
            </dl>
          )}

          <Campo id={`${id}-monto`} label="Monto" error={errores.monto} ayuda={excede ? 'Es más que el saldo pendiente: quedará a favor del cliente.' : undefined}>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">$</span>
              <Input
                id={`${id}-monto`}
                inputMode="numeric"
                autoComplete="off"
                value={monto}
                onChange={(e) => setMonto(formatearMontoInput(e.target.value))}
                className="h-12 pl-7 text-lg font-semibold tabular-nums"
                placeholder="0"
                autoFocus={!!orden}
              />
            </div>
          </Campo>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{tipo === 'ingreso' ? '¿Cómo pagó?' : '¿Cómo se pagó?'}</span>
            <Opciones<MedioPago>
              etiqueta="Medio de pago"
              opciones={MEDIOS_PAGO.map((m) => ({ valor: m, texto: NOMBRE_MEDIO_PAGO[m] }))}
              valor={medio}
              onCambio={setMedio}
              className="grid-flow-row grid-cols-2 sm:grid-flow-col sm:grid-cols-none"
            />
          </div>

          <Campo id={`${id}-concepto`} label="Concepto" opcional={categoria !== 'otro'} error={errores.concepto}>
            <Input
              id={`${id}-concepto`}
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              maxLength={200}
              placeholder={
                tipo === 'gasto' ? 'Ej: pastillas de freno, Repuestos Sur' : conOrden ? 'Ej: transferencia desde la cuenta de la empresa' : 'Ej: venta de neumático usado'
              }
            />
          </Campo>

          <Campo id={`${id}-fecha`} label="Fecha y hora" error={errores.fecha}>
            <Input id={`${id}-fecha`} type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} className="[color-scheme:dark]" />
          </Campo>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={registrar.isPending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={registrar.isPending}>
              {registrar.isPending && <Loader2Icon className="animate-spin" aria-hidden="true" />}
              {tipo === 'ingreso' ? 'Registrar ingreso' : 'Registrar gasto'}
              {montoNumero > 0 && ` de ${formatearCLP(montoNumero)}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
