import { describe, expect, it } from 'vitest';
import { formatearPatente, normalizarPatente } from './patente';

describe('normalizarPatente', () => {
  it('quita guiones, puntos y espacios y pasa a mayúsculas', () => {
    expect(normalizarPatente('rt-px 18')).toBe('RTPX18');
    expect(normalizarPatente('RT.PX·18')).toBe('RTPX18');
  });
});

describe('formatearPatente', () => {
  it('separa los dos últimos dígitos con punto medio', () => {
    expect(formatearPatente('rtpx18')).toBe('RTPX·18');
    expect(formatearPatente('AB-12-34')).toBe('AB12·34');
  });
});
