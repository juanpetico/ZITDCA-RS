import { CalendarIcon } from 'lucide-react';
import { useState } from 'react';
import { es } from 'react-day-picker/locale';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** "2026-12-21" → Date local (sin desfase de zona). */
function aFecha(dia: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dia);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

/** Date local → "2026-12-21". */
function aDia(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const formato = new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

type Props = {
  id?: string;
  /** "YYYY-MM-DD" o "" si no hay fecha. */
  value: string;
  onChange(dia: string): void;
  min?: string;
  max?: string;
  placeholder?: string;
  /** Muestra "Quitar fecha" en el calendario (para campos opcionales). */
  borrable?: boolean;
  variant?: 'outline' | 'ghost';
  size?: 'default' | 'sm';
  className?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
};

/** Selector de día: botón con la fecha y un calendario shadcn en popover. Valor "YYYY-MM-DD". */
export function SelectorFecha({
  id,
  value,
  onChange,
  min,
  max,
  placeholder = 'Elegir fecha',
  borrable,
  variant = 'outline',
  size = 'default',
  className,
  ...aria
}: Props) {
  const [abierto, setAbierto] = useState(false);
  const seleccionada = aFecha(value);
  const desde = min ? aFecha(min) : undefined;
  const hasta = max ? aFecha(max) : undefined;
  const deshabilitados = [desde && { before: desde }, hasta && { after: hasta }].filter((x) => x !== undefined);

  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant={variant}
          size={size}
          data-empty={!seleccionada}
          className={cn(
            'justify-start font-normal data-[empty=true]:text-muted-foreground aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20',
            variant === 'outline' && 'w-full border-input bg-transparent px-3 dark:bg-input/30',
            className,
          )}
          {...aria}
        >
          <CalendarIcon className="text-muted-foreground" aria-hidden="true" />
          <span className="truncate first-letter:uppercase">{seleccionada ? formato.format(seleccionada) : placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          locale={es}
          selected={seleccionada}
          defaultMonth={seleccionada ?? hasta}
          disabled={deshabilitados}
          onSelect={(d) => {
            if (!d) return;
            onChange(aDia(d));
            setAbierto(false);
          }}
          className="[--cell-size:--spacing(9)]"
        />
        {borrable && value && (
          <div className="border-t p-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                onChange('');
                setAbierto(false);
              }}
            >
              Quitar fecha
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Fecha (calendario) + hora. Valor "YYYY-MM-DDTHH:mm", como el de un datetime-local. */
export function SelectorFechaHora({
  id,
  value,
  onChange,
  ...resto
}: Omit<Props, 'borrable' | 'variant' | 'size' | 'placeholder'>) {
  const [dia = '', horaMin = ''] = value.split('T');
  return (
    <div className="grid grid-cols-[1fr_7rem] gap-2">
      <SelectorFecha id={id} value={dia} onChange={(d) => onChange(`${d}T${horaMin || '12:00'}`)} {...resto} />
      <Input
        type="time"
        aria-label="Hora"
        value={horaMin}
        onChange={(e) => e.target.value && onChange(`${dia}T${e.target.value}`)}
        aria-invalid={resto['aria-invalid']}
        className="appearance-none dark:scheme-dark [&::-webkit-calendar-picker-indicator]:hidden"
      />
    </div>
  );
}
