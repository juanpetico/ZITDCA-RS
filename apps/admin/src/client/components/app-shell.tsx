import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { EllipsisIcon, LogOutIcon, SearchIcon, SettingsIcon, UserRoundIcon } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useCerrarSesion } from '@/lib/auth';
import { SECCIONES, SECCIONES_MOVIL, rutaActiva, seccion } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { BotonTema } from './boton-tema';
import { BotonBusqueda, BusquedaGlobal, useBusquedaGlobal } from './busqueda-global';
import { Marca } from './marca';

const itemLateral =
  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground transition-colors hover:bg-realce hover:text-foreground ' +
  'data-[activo=true]:bg-sidebar-accent data-[activo=true]:font-semibold data-[activo=true]:text-sidebar-accent-foreground ' +
  '[&[data-activo=true]_svg]:text-link';

/**
 * Link del menú. Marca su propio estado activo (`data-activo`) para que una sección
 * cubra también rutas hermanas (Clientes → /vehiculos/*).
 */
function NavLink({ to, incluye, ...props }: { to: string; incluye?: string[] } & Omit<ComponentProps<typeof Link>, 'to'>) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const activo = rutaActiva(to, pathname, incluye);
  return <Link to={to} data-activo={activo} aria-current={activo ? 'page' : undefined} {...props} />;
}

/** Estructura de todas las pantallas con sesión: barra lateral (PC) o barra inferior (celular). */
export function AppShell({ username }: { username: string }) {
  return (
    <BusquedaGlobal>
    <div className="min-h-dvh lg:flex">
      <BarraLateral username={username} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-sidebar-border bg-background/90 px-4 backdrop-blur lg:hidden print:hidden">
          <Link to="/" aria-label="Ir a Hoy">
            <Marca subtitulo={null} tamano="sm" />
          </Link>
          <div className="flex items-center gap-1">
            <BotonBuscarMovil />
            <BotonTema />
            <MenuUsuario username={username} compacto />
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-6 px-4 pt-5 pb-28 md:px-8 md:pt-7 lg:pb-10 print:max-w-none print:p-0">
          <Outlet />
        </main>
      </div>

      <BarraInferior />
    </div>
    </BusquedaGlobal>
  );
}

function BarraLateral({ username }: { username: string }) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-4 py-6 lg:flex print:hidden">
      <Link to="/" className="px-2 pb-5" aria-label="Ir a Hoy">
        <Marca />
      </Link>
      <BotonBusqueda className="mb-4" />
      <nav aria-label="Principal" className="flex flex-col gap-1">
        {SECCIONES.map((s) => (
          <NavLink key={s.to} to={s.to} incluye={s.incluye} className={itemLateral}>
            <s.icon className="size-[18px]" aria-hidden="true" />
            {s.label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-1 border-t border-sidebar-border pt-4">
        <NavLink to="/ajustes" className={itemLateral}>
          <SettingsIcon className="size-[18px]" aria-hidden="true" />
          Ajustes
        </NavLink>
        <BotonTema conTexto />
        <MenuUsuario username={username} />
      </div>
    </aside>
  );
}

function MenuUsuario({ username, compacto = false }: { username: string; compacto?: boolean }) {
  const cerrar = useCerrarSesion();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {compacto ? (
          <Button variant="ghost" size="icon" aria-label={`Cuenta ${username}`}>
            <UserRoundIcon className="size-5" />
          </Button>
        ) : (
          <button
            type="button"
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-sidebar-foreground hover:bg-realce hover:text-foreground"
          >
            <UserRoundIcon className="size-[18px]" aria-hidden="true" />
            <span className="truncate">{username}</span>
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={compacto ? 'end' : 'start'} side={compacto ? 'bottom' : 'top'} className="w-56">
        <DropdownMenuLabel className="font-normal text-muted-foreground">
          Sesión iniciada como <span className="font-semibold text-foreground">{username}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/ajustes">
            <SettingsIcon /> Ajustes y seguridad
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => cerrar.mutate()} disabled={cerrar.isPending}>
          <LogOutIcon /> Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const itemInferior =
  'flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors ' +
  'data-[activo=true]:text-link';

function BarraInferior() {
  const [abierto, setAbierto] = useState(false);
  const cerrar = useCerrarSesion();
  const resto = SECCIONES.filter((s) => !SECCIONES_MOVIL.includes(s.to));

  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-sidebar-border bg-sidebar/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden"
    >
      <div className="grid grid-cols-5">
        {SECCIONES_MOVIL.map((to) => {
          const s = seccion(to);
          return (
            <NavLink key={to} to={to} incluye={s.incluye} className={itemInferior}>
              <s.icon className="size-5" aria-hidden="true" />
              {s.corto}
            </NavLink>
          );
        })}

        <Sheet open={abierto} onOpenChange={setAbierto}>
          <SheetTrigger asChild>
            <button type="button" className={itemInferior}>
              <EllipsisIcon className="size-5" aria-hidden="true" />
              Más
            </button>
          </SheetTrigger>
          <SheetContent side="bottom" className="rounded-t-2xl border-sidebar-border bg-sidebar pb-[max(1rem,env(safe-area-inset-bottom))]">
            <SheetHeader>
              <SheetTitle className="font-heading text-lg tracking-wide">Más secciones</SheetTitle>
              <SheetDescription className="sr-only">Resto del menú del admin</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-1 px-4">
              {resto.map((s) => (
                <NavLink key={s.to} to={s.to} incluye={s.incluye} className={cn(itemLateral, 'py-3')} onClick={() => setAbierto(false)}>
                  <s.icon className="size-5" aria-hidden="true" />
                  {s.label}
                </NavLink>
              ))}
              <NavLink to="/ajustes" className={cn(itemLateral, 'py-3')} onClick={() => setAbierto(false)}>
                <SettingsIcon className="size-5" aria-hidden="true" />
                Ajustes y seguridad
              </NavLink>
              <button
                type="button"
                className={cn(itemLateral, 'py-3 text-left')}
                onClick={() => cerrar.mutate()}
                disabled={cerrar.isPending}
              >
                <LogOutIcon className="size-5" aria-hidden="true" />
                Cerrar sesión
              </button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </nav>
  );
}

function BotonBuscarMovil() {
  const { abrir } = useBusquedaGlobal();
  return (
    <Button variant="ghost" size="icon" aria-label="Buscar patente o cliente" onClick={abrir}>
      <SearchIcon className="size-5" />
    </Button>
  );
}
