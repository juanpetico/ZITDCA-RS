import { useLayoutEffect, useRef, type ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { formatearNumeroInput } from '@/lib/formato';

/**
 * Campo numérico que pone el punto de miles mientras se escribe ("70000" → "70.000").
 * Con `decimales` acepta coma decimal ("1,5"). Mantiene el cursor en su lugar al reformatear.
 * `onChange` recibe el texto ya formateado; los schemas de @zitdcars/shared aceptan los puntos.
 */
export function InputNumero({
  value,
  onChange,
  decimales = false,
  maxDigitos,
  ...props
}: Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> & {
  value: string;
  onChange(valor: string): void;
  decimales?: boolean;
  maxDigitos?: number;
}) {
  const ref = useRef<HTMLInputElement>(null);
  // Cuántos dígitos (o coma) había a la izquierda del cursor antes de formatear.
  const pendiente = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || pendiente.current === null || document.activeElement !== el) return;
    let vistos = 0;
    let pos = 0;
    while (pos < el.value.length && vistos < pendiente.current) {
      if (/[\d,]/.test(el.value[pos]!)) vistos++;
      pos++;
    }
    el.setSelectionRange(pos, pos);
    pendiente.current = null;
  }, [value]);

  return (
    <Input
      ref={ref}
      inputMode={decimales ? 'decimal' : 'numeric'}
      autoComplete="off"
      {...props}
      value={value}
      onChange={(e) => {
        let texto = e.target.value;
        // Con decimales, un "." recién escrito o pegado ("1.5") es la coma decimal; los puntos
        // de miles los pone el formato, así que solo cuenta si hay más puntos que antes.
        const puntos = (t: string) => t.split('.').length - 1;
        if (decimales && !texto.includes(',') && puntos(texto) > puntos(value)) {
          const i = texto.lastIndexOf('.');
          texto = `${texto.slice(0, i).replace(/\./g, '')},${texto.slice(i + 1)}`;
        }
        const cursor = e.target.selectionStart ?? texto.length;
        pendiente.current = texto.slice(0, cursor).replace(/[^\d,]/g, '').length;
        onChange(formatearNumeroInput(texto, { decimales, maxDigitos }));
      }}
    />
  );
}
