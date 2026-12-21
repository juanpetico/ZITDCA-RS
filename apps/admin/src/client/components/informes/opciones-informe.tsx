import type { OpcionesInforme as Opciones } from '@zitdcars/shared';
import { useId } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

const OPCIONES: { clave: keyof Opciones; texto: string; detalle: string }[] = [
  { clave: 'precios', texto: 'Precios', detalle: 'Valor de cada trabajo y totales' },
  { clave: 'fotos', texto: 'Fotos', detalle: 'Antes y después del trabajo' },
  { clave: 'km', texto: 'Kilometraje', detalle: 'Km al ingresar el vehículo' },
];

/** Qué incluye el informe. */
export function OpcionesInforme({ opciones, onCambio }: { opciones: Opciones; onCambio(o: Opciones): void }) {
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-medium">Incluir</legend>
      {OPCIONES.map((o) => (
        <div key={o.clave} className="flex items-start gap-3">
          <Checkbox
            id={`${id}-${o.clave}`}
            checked={opciones[o.clave]}
            onCheckedChange={(v) => onCambio({ precios: opciones.precios, fotos: opciones.fotos, km: opciones.km, [o.clave]: v === true })}
            className="mt-0.5 size-5"
          />
          <Label htmlFor={`${id}-${o.clave}`} className="flex-col items-start gap-0.5 font-normal leading-snug">
            <span className="font-medium">{o.texto}</span>
            <span className="text-xs text-muted-foreground">{o.detalle}</span>
          </Label>
        </div>
      ))}
    </fieldset>
  );
}
