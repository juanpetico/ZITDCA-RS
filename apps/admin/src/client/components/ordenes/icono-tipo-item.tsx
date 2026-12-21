import { NOMBRE_TIPO_ITEM, type TipoItem } from '@zitdcars/shared';
import { PackageIcon, ToolboxIcon, WrenchIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const ICONO = { mano_obra: WrenchIcon, repuesto: PackageIcon, mixto: ToolboxIcon } as const;

/** Llave = mano de obra, caja = repuesto, caja de herramientas = las dos cosas en un solo precio. */
export function IconoTipoItem({ tipo, className }: { tipo: TipoItem; className?: string }) {
  const Icono = ICONO[tipo];
  return <Icono className={cn('size-4 shrink-0 text-muted-foreground', className)} aria-label={NOMBRE_TIPO_ITEM[tipo]} />;
}
