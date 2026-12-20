import { useEffect, useState } from 'react';

/** Devuelve `valor` después de que deja de cambiar durante `ms` milisegundos. */
export function useDebounced<T>(valor: T, ms = 250): T {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return v;
}
