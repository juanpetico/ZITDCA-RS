/**
 * Patentes chilenas: se guardan normalizadas (mayúsculas, sin guion, punto ni espacios)
 * y se muestran con un punto medio antes de los dos últimos dígitos: `RTPX18` → `RTPX·18`.
 */
export function normalizarPatente(valor: string): string {
  return valor.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatearPatente(valor: string): string {
  const p = normalizarPatente(valor);
  if (p.length <= 2) return p;
  return `${p.slice(0, -2)}·${p.slice(-2)}`;
}
