/**
 * Normalizadores y formateadores chilenos compartidos entre la API y la SPA.
 * Regla general: en la base se guarda la forma normalizada; en pantalla, la formateada.
 */

/** Minúsculas, sin tildes ni espacios repetidos: para buscar "Muñoz" escribiendo "munoz". */
export function normalizarTexto(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// ── RUT ──────────────────────────────────────────────────────────────────────

/** `12.345.678-k` → `12345678K` (cuerpo + dígito verificador, sin puntos ni guion). */
export function normalizarRut(valor: string): string {
  return valor.toUpperCase().replace(/[^0-9K]/g, '');
}

function digitoVerificador(cuerpo: string): string {
  let suma = 0;
  let factor = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += Number(cuerpo[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const resto = 11 - (suma % 11);
  return resto === 11 ? '0' : resto === 10 ? 'K' : String(resto);
}

/** Valida el dígito verificador (módulo 11). Acepta el RUT con o sin formato. */
export function rutValido(valor: string): boolean {
  const rut = normalizarRut(valor);
  if (!/^\d{7,8}[0-9K]$/.test(rut)) return false;
  return digitoVerificador(rut.slice(0, -1)) === rut.slice(-1);
}

/** `12345678K` → `12.345.678-K`. */
export function formatearRut(valor: string): string {
  const rut = normalizarRut(valor);
  if (rut.length < 2) return rut;
  const cuerpo = rut.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${cuerpo}-${rut.slice(-1)}`;
}

// ── Teléfono ─────────────────────────────────────────────────────────────────

/**
 * Normaliza a dígitos con código de país (formato de wa.me): `9 1234 5678` → `56912345678`.
 * Números de 9 dígitos se asumen chilenos (+56); de 8, celulares antiguos sin el 9 inicial.
 * Devuelve null si no parece un teléfono.
 */
export function normalizarTelefono(valor: string): string | null {
  let d = valor.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 8) d = `569${d}`;
  else if (d.length === 9) d = `56${d}`;
  if (d.length < 10 || d.length > 15) return null;
  return d;
}

/** `56912345678` → `+56 9 1234 5678`; otros países: `+<dígitos>`. */
export function formatearTelefono(valor: string): string {
  const d = valor.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('569')) return `+56 9 ${d.slice(3, 7)} ${d.slice(7)}`;
  if (d.length === 11 && d.startsWith('56')) return `+56 ${d.slice(2, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  return `+${d}`;
}

/** Link de WhatsApp gratuito (sin Business API), con mensaje opcional prellenado. */
export function linkWhatsApp(telefono: string, mensaje?: string): string {
  const d = telefono.replace(/\D/g, '');
  return mensaje ? `https://wa.me/${d}?text=${encodeURIComponent(mensaje)}` : `https://wa.me/${d}`;
}

// ── Montos ───────────────────────────────────────────────────────────────────

const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });

/** Pesos enteros → `$340.000`. */
export function formatearCLP(monto: number): string {
  return clp.format(monto);
}
