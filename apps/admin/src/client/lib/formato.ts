const ZONA = 'America/Santiago';

/** "20 dic 2026, 18:45" en hora de Chile. */
export function fechaHora(iso: string): string {
  return new Intl.DateTimeFormat('es-CL', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: ZONA,
  }).format(new Date(iso));
}

const relativo = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

/** "hace 5 minutos", "ayer", "hace 3 días". */
export function haceCuanto(iso: string, ahora = Date.now()): string {
  const seg = Math.round((Date.parse(iso) - ahora) / 1000);
  const abs = Math.abs(seg);
  if (abs < 60) return 'recién';
  if (abs < 3600) return relativo.format(Math.round(seg / 60), 'minute');
  if (abs < 86_400) return relativo.format(Math.round(seg / 3600), 'hour');
  return relativo.format(Math.round(seg / 86_400), 'day');
}

/** Descripción legible del dispositivo a partir del User-Agent: "Chrome en Android". */
export function describirDispositivo(ua: string | null): { texto: string; movil: boolean } {
  if (!ua) return { texto: 'Dispositivo desconocido', movil: false };
  const so = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Mac OS X|Macintosh/.test(ua)
            ? 'Mac'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;
  const navegador = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /SamsungBrowser/.test(ua)
        ? 'Samsung Internet'
        : /Firefox\/|FxiOS/.test(ua)
          ? 'Firefox'
          : /Chrome\/|CriOS/.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : null;
  const movil = /iPhone|Android.*Mobile|Mobile/.test(ua);
  if (!so && !navegador) return { texto: 'Dispositivo desconocido', movil };
  return { texto: [navegador, so].filter(Boolean).join(' en '), movil };
}

/** "2026-12-20T18:45" en hora local, para <input type="datetime-local">. */
export function ahoraLocal(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/** "14:30" en hora de Chile. */
export function hora(iso: string): string {
  return new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONA }).format(new Date(iso));
}

/** "2026-12-21" → "domingo 21 de diciembre" (o con año si no es el actual). */
export function nombreDia(dia: string): string {
  const fecha = new Date(`${dia}T12:00:00Z`);
  const conAnio = dia.slice(0, 4) !== String(new Date().getFullYear());
  return new Intl.DateTimeFormat('es-CL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(conAnio ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(fecha);
}

/** Suma días a una fecha "YYYY-MM-DD". */
export function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Agrupa los miles con punto: "7000" → "7.000" (sin depender de Intl, que no agrupa 4 cifras en todos los navegadores). */
function agruparMiles(digitos: string): string {
  return digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Mientras se escribe un número: "70000" → "70.000". Con `decimales`, acepta coma decimal
 * ("1,5"); el punto siempre es separador de miles.
 */
export function formatearNumeroInput(valor: string, { decimales = false, maxDigitos = 9 } = {}): string {
  const [entera = '', ...resto] = valor.split(',');
  const digitos = entera.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, maxDigitos);
  if (!decimales || resto.length === 0) return agruparMiles(digitos);
  const fraccion = resto.join('').replace(/\D/g, '').slice(0, 2);
  return `${agruparMiles(digitos) || '0'},${fraccion}`;
}

/** Número guardado → texto para un campo numérico: 1234.5 → "1.234,5". */
export function numeroAInput(n: number | null | undefined): string {
  if (n == null) return '';
  const [entera, fraccion] = String(n).split('.');
  return agruparMiles(entera!) + (fraccion ? `,${fraccion}` : '');
}
