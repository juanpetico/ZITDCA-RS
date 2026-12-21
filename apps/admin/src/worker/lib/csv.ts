/** Campo CSV: comillas si hace falta y sin fórmulas (Excel ejecuta celdas que empiezan con = + - @). */
export function campoCsv(valor: string | number | null): string {
  if (valor === null) return '';
  if (typeof valor === 'number') return String(valor);
  let v = valor;
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Documento CSV para Excel en español: BOM, separador ";" y fin de línea CRLF. */
export function documentoCsv(encabezado: string[], filas: (string | number | null)[][]): string {
  const lineas = [encabezado.map(campoCsv).join(';'), ...filas.map((f) => f.map(campoCsv).join(';'))];
  return `\uFEFF${lineas.join('\r\n')}\r\n`;
}

/** Fecha y hora en Chile para una celda: "08-08-2026 11:00". */
const formato = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'America/Santiago',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const fechaCsv = (iso: string) => formato.format(new Date(iso)).replace(',', '');

/** Respuesta de descarga de un CSV. */
export const cabecerasCsv = (nombre: string) => ({
  'content-type': 'text/csv; charset=utf-8',
  'content-disposition': `attachment; filename="${nombre}"`,
  'cache-control': 'no-store',
});
