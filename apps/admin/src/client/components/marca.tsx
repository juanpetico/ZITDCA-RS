import logo from '@/assets/logo.webp';
import { cn } from '@/lib/utils';

/**
 * Logo del admin: el mismo de la landing (apps/web/src/assets/brand/logo.jpg), en círculo como en
 * su barra de navegación, más el nombre del taller. Si cambia el logo de la web, regenerar
 * src/client/assets/logo.webp y public/favicon.png / apple-touch-icon.png.
 */
export function Marca({
  className,
  subtitulo = 'Administración',
  tamano = 'md',
}: {
  className?: string;
  subtitulo?: string | null;
  tamano?: 'sm' | 'md' | 'lg';
}) {
  return (
    <div className={cn('flex items-center gap-3', tamano === 'lg' && 'flex-col gap-3 text-center', className)}>
      <img
        src={logo}
        alt=""
        width={256}
        height={256}
        className={cn(
          'shrink-0 rounded-full object-cover ring-2 ring-primary/30',
          tamano === 'sm' && 'size-9',
          tamano === 'md' && 'size-11',
          tamano === 'lg' && 'size-24',
        )}
      />
      <div className="flex flex-col leading-tight">
        <span className={cn('font-heading font-bold tracking-wide', tamano === 'lg' ? 'text-2xl' : 'text-[17px]')}>
          ZIT'DCA RS
        </span>
        {subtitulo && <span className="text-xs text-muted-foreground">{subtitulo}</span>}
      </div>
    </div>
  );
}
