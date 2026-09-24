import { describe, expect, it } from 'vitest';
import { scanText, scanValue } from './pan-cvv-scanner.js';

describe('scanText', () => {
  it('detecta un PAN de prueba válido (checksum de Luhn)', () => {
    const findings = scanText('tarjeta: 4111111111111111', 'fixture');

    expect(findings).toEqual([
      { kind: 'PAN_LIKE', excerpt: expect.stringContaining('1111'), source: 'fixture' },
    ]);
    expect(findings[0].excerpt).not.toBe('4111111111111111');
  });

  it('detecta un PAN con espacios o guiones', () => {
    expect(scanText('4111 1111 1111 1111')).toHaveLength(1);
    expect(scanText('4111-1111-1111-1111')).toHaveLength(1);
  });

  it('detecta menciones de CVV sin exponer el número', () => {
    const findings = scanText('cvv: 123');

    expect(findings).toEqual([
      { kind: 'CVV_MENTION', excerpt: expect.not.stringMatching(/123/), source: 'texto' },
    ]);
  });

  it.each(['cvc', 'CVV2', 'security code', 'security_code'])(
    'reconoce la variante %s',
    (label) => {
      expect(scanText(`${label}: 456`)).toHaveLength(1);
    },
  );

  it('no marca UUIDs, correlationIds ni montos como PAN', () => {
    // UUIDs con letras hex mezcladas: ningún tramo tiene 13+ dígitos seguidos,
    // así que no dependen del checksum de Luhn para quedar fuera.
    const noise = [
      '3fa85f64-5717-4562-b3fc-2c963f66afa6',
      'correlation-id: corr-1a2b3c4d-5678-90ab-cdef',
      'amountMinor: 2500000',
      new Date().toISOString(),
    ].join(' ');

    expect(scanText(noise)).toEqual([]);
  });

  it('no marca una corrida de dígitos que no cumple el checksum de Luhn', () => {
    // 16 dígitos, longitud correcta, pero no es un número de tarjeta válido.
    expect(scanText('1234567890123456')).toEqual([]);
  });

  it('texto vacío no produce hallazgos', () => {
    expect(scanText('')).toEqual([]);
  });
});

describe('scanValue', () => {
  it('serializa objetos y encuentra un PAN anidado', () => {
    const findings = scanValue(
      { payload: { note: 'tarjeta 4111111111111111' } },
      'outbox.payload',
    );

    expect(findings).toHaveLength(1);
    expect(findings[0].source).toBe('outbox.payload');
  });

  it('null y undefined no producen hallazgos', () => {
    expect(scanValue(null)).toEqual([]);
    expect(scanValue(undefined)).toEqual([]);
  });

  it('un valor limpio no produce hallazgos', () => {
    expect(scanValue({ paymentId: '1', status: 'APPROVED' })).toEqual([]);
  });
});
