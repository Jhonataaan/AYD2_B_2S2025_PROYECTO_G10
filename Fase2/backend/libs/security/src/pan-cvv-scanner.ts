/**
 * Escáner PCI (SGO2-22): detecta números con forma de PAN y menciones de CVV
 * en texto arbitrario (respuestas de la API, filas de PostgreSQL, mensajes de
 * log, trazas sintéticas). El hallazgo de PAN exige que el candidato de 13 a
 * 19 dígitos pase el checksum de Luhn, igual que una tarjeta real: así no se
 * marca cualquier corrida larga de dígitos (montos, timestamps, fragmentos de
 * UUID) como una fuga.
 */

export type PciFindingKind = 'PAN_LIKE' | 'CVV_MENTION';

export interface PciFinding {
  kind: PciFindingKind;
  /** Fragmento redactado que disparó el hallazgo; nunca el dato completo. */
  excerpt: string;
  /** De dónde vino el texto escaneado (ruta de columna, nombre de log, etc.). */
  source: string;
}

/** 13 a 19 dígitos consecutivos (posiblemente con espacios o guiones), como un PAN. */
const PAN_CANDIDATE_PATTERN = /(?:\d[ -]?){13,19}/g;
/** Aparición de la palabra CVV/CVC junto a una secuencia de 3 o 4 dígitos. */
const CVV_PATTERN = /\bcvv2?\b|\bcvc2?\b|\bsecurity[ _-]?code\b/gi;

/** Checksum de Luhn: lo cumplen los números de tarjeta reales (incluidos los de prueba). */
function passesLuhnChecksum(digitsOnly: string): boolean {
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

function redact(value: string): string {
  if (value.length <= 6) return '*'.repeat(value.length);
  return `${value.slice(0, 2)}${'*'.repeat(value.length - 6)}${value.slice(-4)}`;
}

/** Escanea un texto plano. Nunca lanza; nunca reporta el valor completo hallado. */
export function scanText(text: string, source = 'texto'): PciFinding[] {
  const findings: PciFinding[] = [];
  if (!text) return findings;

  for (const match of text.matchAll(PAN_CANDIDATE_PATTERN)) {
    const candidate = match[0];
    const digitsOnly = candidate.replace(/[ -]/g, '');
    if (digitsOnly.length < 13 || digitsOnly.length > 19) continue;
    if (!passesLuhnChecksum(digitsOnly)) continue;
    findings.push({ kind: 'PAN_LIKE', excerpt: redact(digitsOnly), source });
  }

  for (const match of text.matchAll(CVV_PATTERN)) {
    const start = Math.max(0, (match.index ?? 0) - 10);
    const end = Math.min(text.length, (match.index ?? 0) + match[0].length + 10);
    findings.push({
      kind: 'CVV_MENTION',
      excerpt: text.slice(start, end).replace(/\d{3,4}/g, '***'),
      source,
    });
  }

  return findings;
}

/** Serializa un valor arbitrario (fila de BD, DTO, payload JSON) y lo escanea. */
export function scanValue(value: unknown, source = 'valor'): PciFinding[] {
  if (value === null || value === undefined) return [];
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return scanText(text, source);
}
