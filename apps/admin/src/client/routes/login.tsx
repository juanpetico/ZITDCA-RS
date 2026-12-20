import { authConfigSchema, sessionResponseSchema, type LoginRequest } from '@zitdcars/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { EyeIcon, EyeOffIcon, Loader2Icon, TriangleAlertIcon } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { Marca } from '@/components/marca';
import { Turnstile, type TurnstileHandle } from '@/components/turnstile';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, api, mensajeDeError, sesionQuery } from '@/lib/api';
import { destinoSeguro } from '@/lib/auth';

export const Route = createFileRoute('/login')({
  validateSearch: z.object({ redirect: z.string().max(500).optional() }),
  beforeLoad: async ({ context, search }) => {
    // Con sesión abierta no tiene sentido ver el login.
    const sesion = await context.queryClient.ensureQueryData(sesionQuery);
    if (sesion) throw redirect({ href: destinoSeguro(search.redirect), replace: true });
  },
  component: Login,
});

const authConfigQuery = {
  queryKey: ['auth-config'],
  queryFn: () => api('/api/auth/config', authConfigSchema),
  staleTime: Infinity,
};

function Login() {
  const { redirect: destino } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const config = useQuery(authConfigQuery);
  const siteKey = config.data?.turnstileSiteKey ?? null;

  const [verFrase, setVerFrase] = useState(false);
  const [recordar, setRecordar] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const turnstile = useRef<TurnstileHandle>(null);
  const ids = { usuario: useId(), frase: useId(), recordar: useId(), error: useId() };

  const login = useMutation({
    mutationFn: (datos: LoginRequest) =>
      api('/api/auth/login', sessionResponseSchema, { method: 'POST', body: datos }),
    onSuccess: async (sesion) => {
      queryClient.setQueryData(sesionQuery.queryKey, sesion);
      await navigate({ href: destinoSeguro(destino), replace: true });
    },
    onError: () => turnstile.current?.reset(),
  });

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    login.mutate({
      username: String(form.get('username') ?? ''),
      password: String(form.get('password') ?? ''),
      remember: recordar,
      turnstileToken: token ?? undefined,
    });
  }

  const esperandoTurnstile = siteKey != null && token == null;
  const bloqueado = login.error instanceof ApiError && login.error.code === 'bloqueado';

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <Marca tamano="lg" className="self-center" />

        <section className="flex flex-col gap-6 rounded-2xl border border-sidebar-border bg-card p-6 shadow-2xl shadow-black/40 sm:p-7">
          <div className="flex flex-col gap-1">
            <h1 className="font-heading text-2xl font-bold tracking-wide">Iniciar sesión</h1>
            <p className="text-sm text-muted-foreground">Acceso del taller. La sesión queda abierta en este equipo.</p>
          </div>

          {login.isError && (
            <Alert variant="destructive" id={ids.error} aria-live="assertive">
              <TriangleAlertIcon />
              <AlertDescription>{mensajeDeError(login.error)}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={enviar} className="flex flex-col gap-5" aria-describedby={login.isError ? ids.error : undefined}>
            <div className="flex flex-col gap-2">
              <Label htmlFor={ids.usuario}>Usuario</Label>
              <Input
                id={ids.usuario}
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                autoFocus
                maxLength={40}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor={ids.frase}>Frase de contraseña</Label>
              <div className="relative">
                <Input
                  id={ids.frase}
                  name="password"
                  type={verFrase ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  maxLength={200}
                  className="pr-12"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground"
                  onClick={() => setVerFrase((v) => !v)}
                  aria-label={verFrase ? 'Ocultar frase' : 'Mostrar frase'}
                  aria-pressed={verFrase}
                >
                  {verFrase ? <EyeOffIcon /> : <EyeIcon />}
                </Button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Checkbox
                id={ids.recordar}
                checked={recordar}
                onCheckedChange={(v) => setRecordar(v === true)}
                className="size-5"
              />
              <Label htmlFor={ids.recordar} className="flex-col items-start gap-0.5 font-normal leading-snug">
                Mantener sesión en este dispositivo
                <span className="text-xs text-muted-foreground">
                  {recordar ? '30 días, se renueva con el uso' : 'Se cierra al cerrar el navegador'}
                </span>
              </Label>
            </div>

            {siteKey && <Turnstile ref={turnstile} siteKey={siteKey} onToken={setToken} />}

            <Button type="submit" size="lg" disabled={login.isPending || esperandoTurnstile || bloqueado} className="mt-1">
              {login.isPending && <Loader2Icon className="animate-spin" aria-hidden="true" />}
              {login.isPending ? 'Entrando…' : 'Entrar'}
            </Button>
          </form>
        </section>

        <p className="text-center text-xs text-muted-foreground">¿Olvidaste la frase? Pídele a Jota que la restablezca.</p>
      </div>
    </main>
  );
}
