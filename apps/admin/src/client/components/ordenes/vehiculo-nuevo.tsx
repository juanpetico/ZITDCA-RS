import {
  clienteInputSchema,
  formatearPatente,
  formatearTelefono,
  vehiculoInputSchema,
  type VehiculoDetalle,
} from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { Loader2Icon, SearchIcon, TriangleAlertIcon } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Campo, erroresZod } from '@/components/campo';
import { SelectorMarca } from '@/components/selector-marca';
import { SelectorModelo } from '@/components/selector-modelo';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useDebounced } from '@/hooks/use-debounced';
import { ApiError, mensajeDeError } from '@/lib/api';
import { clientesQuery, useGuardarCliente, useGuardarVehiculo } from '@/lib/clientes';
import { cn } from '@/lib/utils';

/**
 * Patente que no está registrada: se crea el vehículo y, si hace falta, el cliente,
 * sin salir de la recepción. Solo lo mínimo; el resto se completa después en la ficha.
 */
export function VehiculoNuevo({ patente, onCreado }: { patente: string; onCreado(v: VehiculoDetalle): void }) {
  const id = useId();
  const [modo, setModo] = useState<'nuevo' | 'existente'>('nuevo');
  const [v, setV] = useState({ marca: '', modelo: '', anio: '', nombre: '', telefono: '' });
  const [clienteId, setClienteId] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const q = useDebounced(busqueda.trim());
  const candidatos = useQuery({ ...clientesQuery(q, 'todos'), enabled: modo === 'existente' && q.length >= 2 });
  const guardarCliente = useGuardarCliente();
  const guardarVehiculo = useGuardarVehiculo();
  const pendiente = guardarCliente.isPending || guardarVehiculo.isPending;
  const error = guardarCliente.error ?? guardarVehiculo.error;

  const cambiar = (campo: keyof typeof v) => (e: { target: { value: string } }) => {
    setV((p) => ({ ...p, [campo]: e.target.value }));
    if (errores[campo]) setErrores(({ [campo]: _, ...r }) => r);
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const nuevos: Record<string, string> = {};
    const datosVehiculo = { clienteId: clienteId ?? 'pendiente', patente, marca: v.marca, modelo: v.modelo, anio: v.anio };
    const rv = vehiculoInputSchema.safeParse(datosVehiculo);
    if (!rv.success) Object.assign(nuevos, erroresZod(rv.error.issues));
    const datosCliente = { tipo: 'persona' as const, nombre: v.nombre, telefono: v.telefono };
    if (modo === 'nuevo') {
      const rc = clienteInputSchema.safeParse(datosCliente);
      if (!rc.success) Object.assign(nuevos, erroresZod(rc.error.issues));
    } else if (!clienteId) nuevos.clienteId = 'Elige el dueño';
    setErrores(nuevos);
    if (Object.keys(nuevos).length) return;

    try {
      const dueno = modo === 'nuevo' ? (await guardarCliente.mutateAsync(datosCliente)).id : clienteId!;
      onCreado(await guardarVehiculo.mutateAsync({ ...datosVehiculo, clienteId: dueno }));
    } catch (err) {
      if (err instanceof ApiError) setErrores(err.campos);
    }
  }

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        <span className="font-heading font-semibold tracking-wide text-foreground">{formatearPatente(patente)}</span> no está
        registrada. Ingresa el vehículo y su dueño.
      </p>
      {error && Object.keys(errores).length === 0 && (
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertDescription>{mensajeDeError(error)}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_7rem]">
        <Campo id={`${id}-marca`} label="Marca" error={errores.marca}>
          <SelectorMarca
            id={`${id}-marca`}
            value={v.marca}
            onChange={(marca) => {
              if (marca !== v.marca) cambiar('modelo')({ target: { value: '' } });
              cambiar('marca')({ target: { value: marca } });
            }}
            autoFocus
          />
        </Campo>
        <Campo id={`${id}-modelo`} label="Modelo" error={errores.modelo}>
          <SelectorModelo id={`${id}-modelo`} marca={v.marca} value={v.modelo} onChange={(modelo) => cambiar('modelo')({ target: { value: modelo } })} />
        </Campo>
        <Campo id={`${id}-anio`} label="Año" opcional error={errores.anio}>
          <Input id={`${id}-anio`} value={v.anio} onChange={cambiar('anio')} inputMode="numeric" maxLength={4} autoComplete="off" />
        </Campo>
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium">Dueño</legend>
        <Tabs value={modo} onValueChange={(m) => setModo(m as typeof modo)}>
          <TabsList className="h-11! w-full">
            <TabsTrigger value="nuevo" className="h-full">
              Cliente nuevo
            </TabsTrigger>
            <TabsTrigger value="existente" className="h-full">
              Ya es cliente
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {modo === 'nuevo' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo id={`${id}-nombre`} label="Nombre y apellido" error={errores.nombre}>
              <Input id={`${id}-nombre`} value={v.nombre} onChange={cambiar('nombre')} autoComplete="off" autoCapitalize="words" />
            </Campo>
            <Campo id={`${id}-telefono`} label="Teléfono (WhatsApp)" error={errores.telefono}>
              <Input id={`${id}-telefono`} value={v.telefono} onChange={cambiar('telefono')} type="tel" inputMode="tel" autoComplete="off" />
            </Campo>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                aria-label="Buscar cliente"
                placeholder="Nombre, teléfono o RUT"
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value);
                  setClienteId(null);
                }}
                className="pl-9"
              />
            </div>
            {errores.clienteId && <p className="text-sm text-destructive">{errores.clienteId}</p>}
            <div role="radiogroup" aria-label="Dueño" className="flex max-h-60 flex-col gap-1 overflow-y-auto">
              {(candidatos.data?.clientes ?? []).slice(0, 8).map((c) => (
                <label
                  key={c.id}
                  className={cn(
                    'flex cursor-pointer flex-col rounded-lg border px-3 py-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring',
                    clienteId === c.id ? 'border-primary bg-accent' : 'border-transparent hover:bg-realce',
                  )}
                >
                  <input type="radio" name={`${id}-cliente`} className="sr-only" checked={clienteId === c.id} onChange={() => setClienteId(c.id)} />
                  <span className="text-sm font-semibold">{c.nombre}</span>
                  <span className="text-[13px] text-muted-foreground">{formatearTelefono(c.telefono)}</span>
                </label>
              ))}
              {q.length >= 2 && candidatos.data?.clientes.length === 0 && (
                <p className="py-3 text-center text-sm text-muted-foreground">Sin resultados. Usa “Cliente nuevo”.</p>
              )}
            </div>
          </div>
        )}
      </fieldset>

      <Button type="submit" disabled={pendiente} className="self-start">
        {pendiente && <Loader2Icon className="animate-spin" aria-hidden="true" />}
        Registrar y continuar
      </Button>
    </form>
  );
}
