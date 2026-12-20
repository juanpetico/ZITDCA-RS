import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * Campo de formulario: etiqueta, control y mensaje de error. Conecta solo `aria-invalid`
 * y `aria-describedby` en el control (el hijo debe tener el mismo `id`).
 */
export function Campo({
  id,
  label,
  error,
  ayuda,
  opcional,
  className,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  ayuda?: ReactNode;
  opcional?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const descripcion = [error && `${id}-error`, ayuda && `${id}-ayuda`].filter(Boolean).join(' ') || undefined;
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        'aria-invalid': error ? true : undefined,
        'aria-describedby': descripcion,
      })
    : children;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Label htmlFor={id}>
        {label}
        {opcional && <span className="font-normal text-muted-foreground">(opcional)</span>}
      </Label>
      {control}
      {ayuda && !error && (
        <p id={`${id}-ayuda`} className="text-[13px] text-muted-foreground">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Convierte los issues de zod en `{ campo: mensaje }` (el primero de cada campo). */
export function erroresZod(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const k = String(i.path[0] ?? '_');
    out[k] ??= i.message;
  }
  return out;
}
