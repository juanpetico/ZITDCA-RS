import { MoonIcon, SunIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTema } from '@/lib/tema';
import { cn } from '@/lib/utils';

/** Cambia entre claro y oscuro. La opción "según el sistema" está en Ajustes. */
export function BotonTema({ conTexto = false, className }: { conTexto?: boolean; className?: string }) {
  const { oscuro, cambiar } = useTema();
  const Icono = oscuro ? SunIcon : MoonIcon;
  const texto = oscuro ? 'Modo claro' : 'Modo oscuro';

  if (conTexto) {
    return (
      <button
        type="button"
        onClick={() => cambiar(oscuro ? 'claro' : 'oscuro')}
        className={cn(
          'flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-sidebar-foreground hover:bg-realce hover:text-foreground',
          className,
        )}
      >
        <Icono className="size-[18px]" aria-hidden="true" />
        {texto}
      </button>
    );
  }
  return (
    <Button variant="ghost" size="icon" aria-label={texto} title={texto} onClick={() => cambiar(oscuro ? 'claro' : 'oscuro')} className={className}>
      <Icono className="size-5" />
    </Button>
  );
}
