import type { ReactNode } from 'react';

/** Título de página con texto secundario opcional y acciones a la derecha. */
export function Encabezado({ titulo, detalle, acciones }: { titulo: string; detalle?: ReactNode; acciones?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {detalle && <p className="mb-1 text-[13px] text-muted-foreground">{detalle}</p>}
        <h1 className="font-heading text-3xl font-bold tracking-wide md:text-[34px]">{titulo}</h1>
      </div>
      {acciones && <div className="flex flex-wrap gap-2.5">{acciones}</div>}
    </header>
  );
}
