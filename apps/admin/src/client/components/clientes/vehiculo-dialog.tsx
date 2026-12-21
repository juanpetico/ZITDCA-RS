import { formatearPatente, normalizarPatente, vehiculoInputSchema, type Vehiculo, type VehiculoDetalle, type VehiculoInput } from '@zitdcars/shared';
import { Link } from '@tanstack/react-router';
import { Loader2Icon, TriangleAlertIcon } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { SelectorMarca } from '@/components/selector-marca';
import { SelectorModelo } from '@/components/selector-modelo';
import { Campo, erroresZod } from '@/components/campo';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, mensajeDeError } from '@/lib/api';
import { useGuardarVehiculo } from '@/lib/clientes';

type Valores = { patente: string; marca: string; modelo: string; anio: string; notas: string };

const iniciales = (v?: Vehiculo): Valores => ({
  patente: v ? formatearPatente(v.patente) : '',
  marca: v?.marca ?? '',
  modelo: v?.modelo ?? '',
  anio: v?.anio ? String(v.anio) : '',
  notas: v?.notas ?? '',
});

/** Diálogo para agregar un vehículo a un cliente o editar uno existente. */
export function VehiculoDialog({
  open,
  onOpenChange,
  clienteId,
  vehiculo,
  onGuardado,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  clienteId: string;
  vehiculo?: Vehiculo;
  onGuardado?(v: VehiculoDetalle): void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl tracking-wide">{vehiculo ? 'Editar vehículo' : 'Agregar vehículo'}</DialogTitle>
          <DialogDescription>Patente, marca, modelo y año. Sin VIN.</DialogDescription>
        </DialogHeader>
        {/* key: al reabrir el diálogo el formulario parte de cero. */}
        {open && (
          <Formulario
            key={vehiculo?.id ?? 'nuevo'}
            clienteId={clienteId}
            vehiculo={vehiculo}
            onCancelar={() => onOpenChange(false)}
            onGuardado={(v) => {
              onOpenChange(false);
              onGuardado?.(v);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({
  clienteId,
  vehiculo,
  onCancelar,
  onGuardado,
}: {
  clienteId: string;
  vehiculo?: Vehiculo;
  onCancelar(): void;
  onGuardado(v: VehiculoDetalle): void;
}) {
  const [v, setV] = useState<Valores>(() => iniciales(vehiculo));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [duplicado, setDuplicado] = useState<string | null>(null);
  const guardar = useGuardarVehiculo(vehiculo?.id);
  const id = useId();
  const ids = (c: keyof Valores) => `${id}-${c}`;

  const cambiar = (campo: keyof Valores) => (e: { target: { value: string } }) => {
    setV((p) => ({ ...p, [campo]: e.target.value }));
    if (errores[campo]) setErrores(({ [campo]: _, ...resto }) => resto);
    if (campo === 'patente') setDuplicado(null);
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    const datos: VehiculoInput = { clienteId, ...v };
    const r = vehiculoInputSchema.safeParse(datos);
    if (!r.success) {
      setErrores(erroresZod(r.error.issues));
      return;
    }
    setErrores({});
    guardar.mutate(datos, {
      onSuccess: onGuardado,
      onError: (err) => {
        if (!(err instanceof ApiError)) return;
        setErrores(err.campos);
        if (err.code === 'patente_duplicada' && typeof err.extra.vehiculoId === 'string') setDuplicado(err.extra.vehiculoId);
      },
    });
  }

  const errorGeneral = guardar.isError && Object.keys(errores).length === 0;

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
      {errorGeneral && (
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertDescription>{mensajeDeError(guardar.error)}</AlertDescription>
        </Alert>
      )}

      <Campo id={ids('patente')} label="Patente" error={errores.patente}>
        <Input
          id={ids('patente')}
          value={v.patente}
          onChange={cambiar('patente')}
          onBlur={() => v.patente && setV((p) => ({ ...p, patente: formatearPatente(normalizarPatente(p.patente)) }))}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={10}
          autoFocus={!vehiculo}
          className="h-12 font-heading text-xl font-semibold tracking-[0.12em] uppercase"
        />
      </Campo>
      {duplicado && (
        <p className="-mt-2 text-sm">
          <Link to="/vehiculos/$vehiculoId" params={{ vehiculoId: duplicado }} className="text-link underline-offset-4 hover:underline">
            Ver el vehículo que ya tiene esta patente
          </Link>
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo id={ids('marca')} label="Marca" error={errores.marca}>
          <SelectorMarca
            id={ids('marca')}
            value={v.marca}
            onChange={(marca) => {
              if (marca !== v.marca) cambiar('modelo')({ target: { value: '' } });
              cambiar('marca')({ target: { value: marca } });
            }}
          />
        </Campo>
        <Campo id={ids('modelo')} label="Modelo" error={errores.modelo}>
          <SelectorModelo id={ids('modelo')} marca={v.marca} value={v.modelo} onChange={(modelo) => cambiar('modelo')({ target: { value: modelo } })} />
        </Campo>
      </div>

      <Campo id={ids('anio')} label="Año" opcional error={errores.anio} className="sm:max-w-40">
        <Input id={ids('anio')} value={v.anio} onChange={cambiar('anio')} inputMode="numeric" autoComplete="off" maxLength={4} />
      </Campo>

      <Campo id={ids('notas')} label="Notas" opcional error={errores.notas}>
        <Textarea id={ids('notas')} value={v.notas} onChange={cambiar('notas')} rows={2} maxLength={2000} />
      </Campo>

      <DialogFooter className="mt-2 gap-2">
        <Button type="button" variant="outline" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={guardar.isPending}>
          {guardar.isPending && <Loader2Icon className="animate-spin" aria-hidden="true" />}
          {vehiculo ? 'Guardar cambios' : 'Agregar vehículo'}
        </Button>
      </DialogFooter>
    </form>
  );
}
