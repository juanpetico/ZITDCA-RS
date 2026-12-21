import {
  PASSWORD_MIN,
  cambiarPasswordSchema,
  iniciosResponseSchema,
  sesionesResponseSchema,
  type CambiarPasswordRequest,
  type SesionActiva,
} from '@zitdcars/shared';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { CircleCheckIcon, CircleXIcon, Loader2Icon, MonitorIcon, SmartphoneIcon, TriangleAlertIcon } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Encabezado } from '@/components/encabezado';
import { Opciones } from '@/components/opciones';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { api, healthQuery, mensajeDeError } from '@/lib/api';
import { describirDispositivo, fechaHora, haceCuanto } from '@/lib/formato';
import { useTema, type PreferenciaTema } from '@/lib/tema';

export const Route = createFileRoute('/_app/ajustes')({
  component: Ajustes,
});

const sesionesQuery = queryOptions({
  queryKey: ['auth', 'sesiones'],
  queryFn: () => api('/api/auth/sesiones', sesionesResponseSchema),
});

const iniciosQuery = queryOptions({
  queryKey: ['auth', 'inicios'],
  queryFn: () => api('/api/auth/inicios', iniciosResponseSchema),
});

function Ajustes() {
  return (
    <>
      <Encabezado titulo="Ajustes" detalle="Cuenta compartida del taller" />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="flex flex-col gap-6">
          <Apariencia />
          <CambiarFrase />
          <Sistema />
        </div>
        <div className="flex flex-col gap-6">
          <Sesiones />
          <Inicios />
        </div>
      </div>
    </>
  );
}

function Tarjeta({
  titulo,
  descripcion,
  accion,
  children,
}: {
  titulo: string;
  descripcion?: string;
  accion?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-xl border border-sidebar-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={id} className="font-heading text-lg font-semibold tracking-wide">
            {titulo}
          </h2>
          {descripcion && <p className="text-sm text-muted-foreground">{descripcion}</p>}
        </div>
        {accion}
      </div>
      {children}
    </section>
  );
}

// ── Apariencia ────────────────────────────────────────────────────────────────

function Apariencia() {
  const { preferencia, cambiar } = useTema();
  return (
    <Tarjeta titulo="Apariencia" descripcion="Se guarda en este dispositivo: cada celular o PC puede tener la suya.">
      <Opciones<PreferenciaTema>
        etiqueta="Tema"
        opciones={[
          { valor: 'oscuro', texto: 'Oscuro' },
          { valor: 'claro', texto: 'Claro' },
          { valor: 'sistema', texto: 'Según el sistema' },
        ]}
        valor={preferencia}
        onCambio={cambiar}
      />
      {preferencia === 'sistema' && (
        <p className="text-xs text-muted-foreground">Sigue la configuración del celular o del PC (por ejemplo, oscuro de noche).</p>
      )}
    </Tarjeta>
  );
}

// ── Cambiar frase ─────────────────────────────────────────────────────────────

function CambiarFrase() {
  const queryClient = useQueryClient();
  const ids = { actual: useId(), nueva: useId(), repetir: useId() };
  const [errores, setErrores] = useState<Partial<Record<'nueva' | 'repetir', string>>>({});

  const cambiar = useMutation({
    mutationFn: (datos: CambiarPasswordRequest) => api('/api/auth/password', undefined, { method: 'POST', body: datos }),
    onSuccess: () => {
      toast.success('Frase actualizada. Se cerraron las sesiones de los demás dispositivos.');
      void queryClient.invalidateQueries({ queryKey: ['auth'] });
    },
  });

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const datos = { actual: String(form.get('actual') ?? ''), nueva: String(form.get('nueva') ?? '') };
    const repetir = String(form.get('repetir') ?? '');

    const r = cambiarPasswordSchema.safeParse(datos);
    const nuevos: typeof errores = {};
    if (!r.success) {
      const issue = r.error.issues.find((i) => i.path[0] === 'nueva');
      if (issue) nuevos.nueva = issue.message;
    }
    if (datos.nueva !== repetir) nuevos.repetir = 'Las frases no coinciden';
    setErrores(nuevos);
    if (!r.success || nuevos.repetir) return;

    cambiar.mutate(r.data, { onSuccess: () => formEl.reset() });
  }

  return (
    <Tarjeta
      titulo="Cambiar frase de contraseña"
      descripcion={`Usa una frase larga y fácil de recordar (mínimo ${PASSWORD_MIN} caracteres), por ejemplo cuatro palabras al azar.`}
    >
      {cambiar.isError && (
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertDescription>{mensajeDeError(cambiar.error)}</AlertDescription>
        </Alert>
      )}
      <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        {/* Campo de usuario oculto para que los gestores de contraseñas asocien la frase a la cuenta. */}
        <input type="text" name="username" autoComplete="username" className="hidden" aria-hidden="true" tabIndex={-1} />
        <Campo id={ids.actual} label="Frase actual">
          <Input id={ids.actual} name="actual" type="password" autoComplete="current-password" required />
        </Campo>
        <Campo id={ids.nueva} label="Nueva frase" error={errores.nueva}>
          <Input
            id={ids.nueva}
            name="nueva"
            type="password"
            autoComplete="new-password"
            minLength={PASSWORD_MIN}
            required
            aria-invalid={errores.nueva ? true : undefined}
            aria-describedby={errores.nueva ? `${ids.nueva}-error` : undefined}
          />
        </Campo>
        <Campo id={ids.repetir} label="Repite la nueva frase" error={errores.repetir}>
          <Input
            id={ids.repetir}
            name="repetir"
            type="password"
            autoComplete="new-password"
            required
            aria-invalid={errores.repetir ? true : undefined}
            aria-describedby={errores.repetir ? `${ids.repetir}-error` : undefined}
          />
        </Campo>
        <Button type="submit" disabled={cambiar.isPending} className="self-start">
          {cambiar.isPending && <Loader2Icon className="animate-spin" aria-hidden="true" />}
          Guardar nueva frase
        </Button>
      </form>
    </Tarjeta>
  );
}

function Campo({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

// ── Sesiones activas ─────────────────────────────────────────────────────────

function Sesiones() {
  const queryClient = useQueryClient();
  const { data, isPending, isError, error } = useQuery(sesionesQuery);
  const otras = data?.sesiones.filter((s) => !s.actual).length ?? 0;

  const cerrarOtras = useMutation({
    mutationFn: () => api('/api/auth/sesiones/cerrar-otras', undefined, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Se cerró la sesión en los demás dispositivos.');
      void queryClient.invalidateQueries({ queryKey: sesionesQuery.queryKey });
    },
    onError: (e) => toast.error(mensajeDeError(e)),
  });

  return (
    <Tarjeta
      titulo="Sesiones activas"
      descripcion="Equipos donde la cuenta está abierta. Si perdiste un celular, cierra su sesión aquí."
      accion={
        otras > 0 && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="sm">
                Cerrar las demás
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Cerrar la sesión en los demás dispositivos?</AlertDialogTitle>
                <AlertDialogDescription>
                  Se cerrarán {otras} {otras === 1 ? 'sesión' : 'sesiones'}. En esos equipos habrá que volver a iniciar
                  sesión con la frase. Este dispositivo sigue conectado.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => cerrarOtras.mutate()}>Cerrar sesiones</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )
      }
    >
      {isPending && <ListaCargando />}
      {isError && <p className="text-sm text-destructive">{mensajeDeError(error)}</p>}
      {data && (
        <ul className="flex flex-col divide-y divide-sidebar-border">
          {data.sesiones.map((s) => (
            <FilaSesion key={s.id} sesion={s} />
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}

function FilaSesion({ sesion }: { sesion: SesionActiva }) {
  const queryClient = useQueryClient();
  const disp = describirDispositivo(sesion.userAgent);
  const Icono = disp.movil ? SmartphoneIcon : MonitorIcon;
  const cerrar = useMutation({
    mutationFn: () => api(`/api/auth/sesiones/${encodeURIComponent(sesion.id)}`, undefined, { method: 'DELETE' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: sesionesQuery.queryKey }),
    onError: (e) => toast.error(mensajeDeError(e)),
  });

  return (
    <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      <Icono className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-semibold">{disp.texto}</span>
          {sesion.actual && <Badge className="bg-accent text-link">Este dispositivo</Badge>}
        </div>
        <span className="text-[13px] text-muted-foreground">
          Activa {haceCuanto(sesion.lastSeenAt)} · desde {fechaHora(sesion.createdAt)}
          {!sesion.persistente && ' · sesión corta'}
        </span>
      </div>
      {!sesion.actual && (
        <Button variant="ghost" size="sm" onClick={() => cerrar.mutate()} disabled={cerrar.isPending}>
          Cerrar
        </Button>
      )}
    </li>
  );
}

// ── Últimos inicios de sesión ────────────────────────────────────────────────

function Inicios() {
  const { data, isPending, isError, error } = useQuery(iniciosQuery);
  return (
    <Tarjeta titulo="Últimos inicios de sesión" descripcion="Los 20 intentos más recientes, correctos y fallidos.">
      {isPending && <ListaCargando />}
      {isError && <p className="text-sm text-destructive">{mensajeDeError(error)}</p>}
      {data && data.inicios.length === 0 && <p className="text-sm text-muted-foreground">Sin registros todavía.</p>}
      {data && data.inicios.length > 0 && (
        <ul className="flex flex-col divide-y divide-sidebar-border">
          {data.inicios.map((i) => (
            <li key={i.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              {i.exito ? (
                <CircleCheckIcon className="size-[18px] shrink-0 text-ok" aria-label="Correcto" />
              ) : (
                <CircleXIcon className="size-[18px] shrink-0 text-danger" aria-label="Fallido" />
              )}
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm">
                  {i.exito ? 'Inicio correcto' : 'Intento fallido'} · {describirDispositivo(i.userAgent).texto}
                </span>
                <span className="text-[13px] text-muted-foreground">
                  {fechaHora(i.createdAt)}
                  {i.ip && ` · IP ${i.ip}`}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}

// ── Sistema ──────────────────────────────────────────────────────────────────

function Sistema() {
  const { data, isError } = useQuery(healthQuery);
  return (
    <Tarjeta titulo="Sistema">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">API</dt>
        <dd>{isError ? 'Sin conexión' : !data ? '…' : data.status === 'ok' ? 'Funcionando' : 'Con problemas'}</dd>
        <dt className="text-muted-foreground">Base de datos</dt>
        <dd>{!data ? '…' : data.db ? 'Conectada' : 'Sin conexión'}</dd>
        <dt className="text-muted-foreground">Entorno</dt>
        <dd>{data?.env ?? '…'}</dd>
      </dl>
    </Tarjeta>
  );
}

function ListaCargando() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Cargando">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-4/5" />
    </div>
  );
}
