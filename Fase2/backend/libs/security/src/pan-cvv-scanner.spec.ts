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

// --- Generación determinista de datos (semilla fija, sin Math.random) ---

/** PRNG mulberry32: misma semilla, misma secuencia en cada ejecución. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generators(seed: number) {
  const random = seededRandom(seed);
  const int = (min: number, max: number) =>
    min + Math.floor(random() * (max - min + 1));
  const digits = (length: number) =>
    Array.from({ length }, () => String(int(0, 9))).join('');
  const hex = (length: number) =>
    Array.from({ length }, () => int(0, 15).toString(16)).join('');
  const uuid = () =>
    `${hex(8)}-${hex(4)}-4${hex(3)}-${['8', '9', 'a', 'b'][int(0, 3)]}${hex(3)}-${hex(12)}`;
  // Timestamps en ms entre 2020 y 2033, como los de Date.now().
  const timestamp = () => String(int(1_577_836_800_000, 1_999_999_999_999));
  const orderDate = () =>
    `${int(2025, 2027)}${String(int(1, 12)).padStart(2, '0')}${String(int(1, 28)).padStart(2, '0')}`;
  /** Completa un número con el dígito verificador de Luhn. */
  const pan = (prefix: string, length: number) => {
    const body = prefix + digits(length - prefix.length - 1);
    for (let check = 0; check <= 9; check += 1) {
      if (passesLuhn(body + String(check))) return body + String(check);
    }
    throw new Error('sin dígito verificador');
  };
  return { int, digits, hex, uuid, timestamp, orderDate, pan };
}

function passesLuhn(digitsOnly: string): boolean {
  let sum = 0;
  let shouldDouble = false;
  for (let i = digitsOnly.length - 1; i >= 0; i -= 1) {
    let digit = Number(digitsOnly[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

const SAMPLES = 10_000;

function countFindings(samples: string[]): number {
  return samples.reduce((total, text) => total + scanText(text).length, 0);
}

describe('scanText: identificadores del sistema no son PAN (determinista)', () => {
  it('10.000 claves inv-ORD-<...>-<timestamp> no producen hallazgos', () => {
    const gen = generators(20261008);
    const timestamps: string[] = [];
    const samples = Array.from({ length: SAMPLES }, (_, i) => {
      const ts = gen.timestamp();
      timestamps.push(ts);
      // Alterna el formato de las pruebas e2e y el de generateOrderNumber().
      const orderNumber =
        i % 2 === 0
          ? `ORD-${i % 4 === 0 ? 'SEC' : 'REC'}-${gen.hex(8)}`
          : `ORD-${gen.orderDate()}-${gen.hex(12).toUpperCase()}`;
      return `{"idempotencyKey": "inv-${orderNumber}-${ts}"}`;
    });

    // La muestra no es trivial: muchos timestamps pasan Luhn por sí solos.
    expect(timestamps.filter(passesLuhn).length).toBeGreaterThan(SAMPLES / 20);
    expect(countFindings(samples)).toBe(0);
  });

  it('10.000 filas con UUIDs no producen hallazgos', () => {
    const gen = generators(7812);
    const samples = Array.from(
      { length: SAMPLES },
      () => `{"id": "${gen.uuid()}", "correlation_id": "${gen.uuid()}"}`,
    );

    expect(countFindings(samples)).toBe(0);
  });

  it('10.000 claves de reintento y deduplicación (con ":" y "-") no producen hallazgos', () => {
    const gen = generators(2033);
    const formats = [
      () => `invoice-retry:${gen.uuid()}:${gen.timestamp()}`,
      () => `shipment-dispatch-retry:${gen.uuid()}:${gen.timestamp()}`,
      () => `retry-${gen.uuid()}-${gen.timestamp()}`,
      () => `RETRY-${gen.uuid()}-${gen.timestamp()}`,
      () => `erp-batch-${gen.timestamp()}-${gen.hex(8)}`,
      () => `order-${gen.timestamp()}`,
    ];
    const samples = Array.from(
      { length: SAMPLES },
      (_, i) => `{"deduplication_key": "${formats[i % formats.length]()}"}`,
    );

    expect(countFindings(samples)).toBe(0);
  });

  it('10.000 timestamps en ms, sueltos o como número JSON, no producen hallazgos', () => {
    const gen = generators(1999);
    const samples = Array.from({ length: SAMPLES }, (_, i) => {
      const ts = gen.timestamp();
      return i % 2 === 0 ? `{"at": ${ts}}` : `procesado en ${ts} ms`;
    });

    expect(countFindings(samples)).toBe(0);
  });
});

describe('scanText: tarjetas sembradas se siguen detectando', () => {
  const gen = generators(4111);

  it.each([
    ['Visa', '4', 13],
    ['Amex', '34', 15],
    ['Amex', '37', 15],
    ['Diners', '36', 14],
    ['Visa', '4', 16],
    ['Mastercard 51-55', '53', 16],
    ['Mastercard 2221-2720', '2345', 16],
    ['Discover', '6011', 16],
    ['JCB', '3530', 16],
    ['UnionPay', '62', 16],
    ['Maestro', '50', 16],
    ['Mir', '2201', 16],
    ['RuPay', '81', 16],
    ['Troy', '9792', 16],
    ['Marca privada', '7', 16],
    ['Visa', '4', 19],
    ['Discover', '65', 19],
    ['UnionPay', '62', 19],
  ])('%s (prefijo %s, %i dígitos)', (_brand, prefix, length) => {
    const card = gen.pan(prefix, length);
    const findings = scanText(`tarjeta ${card} registrada`, 'fixture');

    expect(findings).toHaveLength(1);
    expect(findings[0].kind).toBe('PAN_LIKE');
    expect(JSON.stringify(findings)).not.toContain(card);
  });

  const groupBy4 = (card: string, separator: string) =>
    (card.match(/.{1,4}/g) ?? []).join(separator);

  it.each([
    ['separado por espacios', (card: string) => `tarjeta ${card} fin`],
    ['grupos de 4 con espacio', (card: string) => `tarjeta ${groupBy4(card, ' ')}`],
    ['grupos de 4 con guion', (card: string) => `tarjeta ${groupBy4(card, '-')}`],
    ['valor JSON entre comillas', (card: string) => `{"pan": "${card}"}`],
    ['número JSON', (card: string) => `{"pan": ${card}}`],
    ['tras dos puntos', (card: string) => `pan:${card}`],
    ['tras signo igual', (card: string) => `pan=${card}`],
    ['tras guion bajo', (card: string) => `card_${card}`],
    ['en una ruta URL', (card: string) => `/cards/${card}?x=1`],
    ['pista 2 de banda magnética', (card: string) => `;${card}=2512101`],
  ])('Visa 16 %s', (_context, render) => {
    expect(scanText(render(gen.pan('4', 16)))).toHaveLength(1);
  });

  it('Amex 15 agrupada 4-6-5 con espacios y con guiones', () => {
    const card = gen.pan('37', 15);
    const grouped = [card.slice(0, 4), card.slice(4, 10), card.slice(10)];

    expect(scanText(`amex ${grouped.join(' ')}`)).toHaveLength(1);
    expect(scanText(`amex ${grouped.join('-')}`)).toHaveLength(1);
  });

  it('Visa 19 agrupada con espacios', () => {
    expect(scanText(`tarjeta ${groupBy4(gen.pan('4', 19), ' ')}`)).toHaveLength(1);
  });
});

/**
 * Decisión documentada (SGO3-11 / SGO3-14): para eliminar falsos positivos en
 * identificadores y timestamps, estos formatos YA NO se detectan. Si cambia el
 * criterio, estas pruebas deben actualizarse a propósito, no por olvido.
 */
describe('scanText: casos que deliberadamente ya no se detectan', () => {
  const gen = generators(1);

  it('UATP (tarjetas de aerolínea, empiezan por 1) y prefijo reservado 0', () => {
    expect(scanText(`tarjeta ${gen.pan('1', 15)} fin`)).toEqual([]);
    expect(scanText(`tarjeta ${gen.pan('0', 16)} fin`)).toEqual([]);
  });

  it.each([
    ['pegado a letras antes', (card: string) => `pan${card}`],
    ['pegado a letras después', (card: string) => `${card}abc`],
    ['tras un guion de identificador', (card: string) => `ref-${card}`],
    ['seguido de un guion de identificador', (card: string) => `${card}-x`],
  ])('PAN %s', (_context, render) => {
    expect(scanText(render(gen.pan('4', 16)))).toEqual([]);
  });
});
