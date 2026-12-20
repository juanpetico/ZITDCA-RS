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
