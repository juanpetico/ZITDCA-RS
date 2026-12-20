import { describe, expect, it } from 'vitest';
import { clienteInputSchema, vehiculoInputSchema } from './clientes';
import {
  formatearCLP,
  formatearRut,
  formatearTelefono,
  linkWhatsApp,
  normalizarTelefono,
  normalizarTexto,
  rutValido,
} from './formato';

describe('normalizarTexto', () => {
  it('quita tildes, mayúsculas y espacios extra', () => {
    expect(normalizarTexto('  Andrea   MUÑOZ Pérez ')).toBe('andrea munoz perez');
  });
});

describe('RUT', () => {
  it('valida el dígito verificador', () => {
    expect(rutValido('11.111.111-1')).toBe(true);
    expect(rutValido('12.345.678-5')).toBe(true);
    expect(rutValido('76.086.428-5')).toBe(true);
    expect(rutValido('12.345.678-9')).toBe(false);
    expect(rutValido('abc')).toBe(false);
  });

  it('acepta K minúscula y formatea con puntos y guion', () => {
    expect(rutValido('10.000.013-k')).toBe(true);
    expect(formatearRut('10000013k')).toBe('10.000.013-K');
    expect(formatearRut('123456785')).toBe('12.345.678-5');
  });
});

describe('teléfono', () => {
  it('normaliza celulares chilenos al formato de wa.me', () => {
    expect(normalizarTelefono('9 1234 5678')).toBe('56912345678');
    expect(normalizarTelefono('+56 9 1234 5678')).toBe('56912345678');
    expect(normalizarTelefono('1234 5678')).toBe('56912345678');
    expect(normalizarTelefono('123')).toBeNull();
  });

  it('formatea para mostrar', () => {
    expect(formatearTelefono('56912345678')).toBe('+56 9 1234 5678');
    expect(formatearTelefono('56582123456')).toBe('+56 58 212 3456');
  });

  it('arma el link de WhatsApp con el mensaje codificado', () => {
    expect(linkWhatsApp('56912345678', 'Hola, tu auto está listo')).toBe(
      'https://wa.me/56912345678?text=Hola%2C%20tu%20auto%20est%C3%A1%20listo',
    );
  });
});

describe('formatearCLP', () => {
  it('usa punto de miles y sin decimales', () => {
    expect(formatearCLP(340000).replace(/\s/g, '')).toBe('$340.000');
  });
});

describe('clienteInputSchema', () => {
  it('normaliza RUT y teléfono y vacía los opcionales en blanco', () => {
    const c = clienteInputSchema.parse({
      tipo: 'persona',
      nombre: ' Marcela Rojas ',
      rut: '12.345.678-5',
      telefono: '9 1234 5678',
      email: '',
      contactoNombre: 'no aplica',
      notas: '  ',
    });
    expect(c).toEqual({
      tipo: 'persona',
      nombre: 'Marcela Rojas',
      rut: '123456785',
      telefono: '56912345678',
      email: null,
      contactoNombre: null,
      notas: null,
    });
  });

  it('rechaza RUT y teléfono inválidos', () => {
    const r = clienteInputSchema.safeParse({ tipo: 'empresa', nombre: 'Transportes', rut: '1-1', telefono: '12' });
    expect(r.success).toBe(false);
    const campos = r.error?.issues.map((i) => i.path[0]);
    expect(campos).toContain('rut');
    expect(campos).toContain('telefono');
  });
});

describe('vehiculoInputSchema', () => {
  it('normaliza la patente y acepta el año como texto', () => {
    const v = vehiculoInputSchema.parse({ clienteId: 'C1', patente: 'rt-px·18', marca: 'Chevrolet', modelo: 'Sail', anio: '2020' });
    expect(v).toMatchObject({ patente: 'RTPX18', anio: 2020, notas: null });
  });

  it('rechaza patentes y años imposibles', () => {
    expect(vehiculoInputSchema.safeParse({ clienteId: 'C1', patente: 'ABC', marca: 'x', modelo: 'y' }).success).toBe(false);
    expect(
      vehiculoInputSchema.safeParse({ clienteId: 'C1', patente: 'RTPX18', marca: 'x', modelo: 'y', anio: 1900 }).success,
    ).toBe(false);
  });
});
