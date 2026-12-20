import {
  clienteInputSchema,
  formatearRut,
  formatearTelefono,
  type Cliente,
  type ClienteDetalle,
  type ClienteInput,
  type TipoCliente,
} from '@zitdcars/shared';
import { Building2Icon, Loader2Icon, TriangleAlertIcon, UserRoundIcon } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Campo, erroresZod } from '@/components/campo';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, mensajeDeError } from '@/lib/api';
import { useGuardarCliente } from '@/lib/clientes';
import { cn } from '@/lib/utils';

type Valores = {
  tipo: TipoCliente;
  nombre: string;
  rut: string;
  telefono: string;
  email: string;
  contactoNombre: string;
  notas: string;
};

function valoresIniciales(c?: Cliente): Valores {
  return {
    tipo: c?.tipo ?? 'persona',
    nombre: c?.nombre ?? '',
    rut: c?.rut ? formatearRut(c.rut) : '',
    telefono: c?.telefono ? formatearTelefono(c.telefono) : '',
    email: c?.email ?? '',
    contactoNombre: c?.contactoNombre ?? '',
    notas: c?.notas ?? '',
  };
}

/** Formulario de cliente (crear o editar). Valida con el mismo schema que la API. */
export function ClienteForm({
  cliente,
  onGuardado,
  acciones,
}: {
  cliente?: Cliente;
  onGuardado(c: ClienteDetalle): void;
  /** Botones extra junto a "Guardar" (p. ej. Cancelar). */
  acciones?: ReactNode;
}) {
  const [v, setV] = useState<Valores>(() => valoresIniciales(cliente));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const guardar = useGuardarCliente(cliente?.id);
  const id = useId();
  const ids = (campo: keyof Valores) => `${id}-${campo}`;

  const cambiar = (campo: keyof Valores) => (e: { target: { value: string } }) => {
    setV((prev) => ({ ...prev, [campo]: e.target.value }));
    if (errores[campo]) setErrores(({ [campo]: _, ...resto }) => resto);
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    const datos: ClienteInput = { ...v };
    const r = clienteInputSchema.safeParse(datos);
    if (!r.success) {
      setErrores(erroresZod(r.error.issues));
      return;
    }
    setErrores({});
    guardar.mutate(datos, {
      onSuccess: onGuardado,
      onError: (err) => {
        if (err instanceof ApiError) setErrores(err.campos);
      },
    });
  }

  const empresa = v.tipo === 'empresa';
  const errorGeneral = guardar.isError && Object.keys(errores).length === 0;

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-5">
      {errorGeneral && (
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertDescription>{mensajeDeError(guardar.error)}</AlertDescription>
        </Alert>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Tipo de cliente</legend>
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-sidebar p-1">
          <OpcionTipo
            nombre={`${id}-tipo`}
            valor="persona"
            actual={v.tipo}
            onChange={(t) => setV((p) => ({ ...p, tipo: t }))}
            icono={<UserRoundIcon className="size-4" aria-hidden="true" />}
          >
            Persona
          </OpcionTipo>
          <OpcionTipo
            nombre={`${id}-tipo`}
            valor="empresa"
            actual={v.tipo}
            onChange={(t) => setV((p) => ({ ...p, tipo: t }))}
            icono={<Building2Icon className="size-4" aria-hidden="true" />}
          >
            Empresa
          </OpcionTipo>
        </div>
      </fieldset>

      <Campo id={ids('nombre')} label={empresa ? 'Razón social o nombre de la empresa' : 'Nombre y apellido'} error={errores.nombre}>
        <Input
          id={ids('nombre')}
          value={v.nombre}
          onChange={cambiar('nombre')}
          autoComplete="off"
          autoCapitalize="words"
          maxLength={120}
          autoFocus={!cliente}
        />
      </Campo>

      {empresa && (
        <Campo
          id={ids('contactoNombre')}
          label="Persona de contacto"
          opcional
          ayuda="Quien coordina los autos de la empresa (p. ej. la secretaria)."
          error={errores.contactoNombre}
        >
          <Input id={ids('contactoNombre')} value={v.contactoNombre} onChange={cambiar('contactoNombre')} autoComplete="off" />
        </Campo>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Campo id={ids('telefono')} label="Teléfono (WhatsApp)" error={errores.telefono} ayuda="Ej: 9 1234 5678">
          <Input
            id={ids('telefono')}
            value={v.telefono}
            onChange={cambiar('telefono')}
            type="tel"
            inputMode="tel"
            autoComplete="off"
          />
        </Campo>
        <Campo id={ids('rut')} label="RUT" opcional error={errores.rut} ayuda={empresa ? 'Útil para informes' : undefined}>
          <Input
            id={ids('rut')}
            value={v.rut}
            onChange={cambiar('rut')}
            onBlur={() => v.rut && setV((p) => ({ ...p, rut: formatearRut(p.rut) }))}
            autoComplete="off"
            maxLength={12}
          />
        </Campo>
      </div>

      <Campo id={ids('email')} label="Correo" opcional error={errores.email}>
        <Input id={ids('email')} value={v.email} onChange={cambiar('email')} type="email" inputMode="email" autoComplete="off" />
      </Campo>

      <Campo id={ids('notas')} label="Notas" opcional error={errores.notas}>
        <Textarea id={ids('notas')} value={v.notas} onChange={cambiar('notas')} rows={3} maxLength={2000} />
      </Campo>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={guardar.isPending}>
          {guardar.isPending && <Loader2Icon className="animate-spin" aria-hidden="true" />}
          {cliente ? 'Guardar cambios' : 'Crear cliente'}
        </Button>
        {acciones}
      </div>
    </form>
  );
}

function OpcionTipo({
  nombre,
  valor,
  actual,
  onChange,
  icono,
  children,
}: {
  nombre: string;
  valor: TipoCliente;
  actual: TipoCliente;
  onChange(t: TipoCliente): void;
  icono: ReactNode;
  children: ReactNode;
}) {
  const marcado = valor === actual;
  return (
    <label
      className={cn(
        'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring',
        marcado ? 'bg-primary text-primary-foreground' : 'text-sidebar-foreground hover:bg-white/5',
      )}
    >
      <input type="radio" name={nombre} value={valor} checked={marcado} onChange={() => onChange(valor)} className="sr-only" />
      {icono}
      {children}
    </label>
  );
}
