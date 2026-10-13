/**
 * Manifest JSON por corrida: registro de lo planeado y de lo creado, para que
 * cleanup pueda deshacerlo aunque prepare falle a medias.
 *
 * Nunca contiene secretos: ni contraseñas, ni tokens, ni hashes. Antes de cada
 * escritura se revisa el contenido (assertNoSecrets) y se escribe de forma
 * atómica (archivo temporal + rename) para no dejar un JSON truncado.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertRunId } from './plan.mjs';

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_RUNS_DIR = path.resolve(LIB_DIR, '..', '..', 'runs');

// Claves que no pueden aparecer en el manifest, y formatos de hash/token conocidos.
const FORBIDDEN_KEYS = /pass(word)?|hash|secret|token|authorization|cookie|database_?url/i;
const FORBIDDEN_VALUES = [/\$argon2/i, /\$2[aby]\$\d\d\$/, /^eyJ[\w-]+\.[\w-]+\./, /postgres(ql)?:\/\/[^\s@]+:[^\s@]+@/i];

export class ManifestError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ManifestError';
  }
}

export function runsDir(env = process.env) {
  return env.LOAD_RUNS_DIR ? path.resolve(env.LOAD_RUNS_DIR) : DEFAULT_RUNS_DIR;
}

export function manifestPath(runId, env = process.env) {
  return path.join(runsDir(env), assertRunId(runId), 'manifest.json');
}

/**
 * Lanza ManifestError si encuentra claves o valores sensibles, o alguno de los
 * valores secretos indicados (por ejemplo, contraseñas leídas del entorno).
 */
export function assertNoSecrets(manifest, secretValues = []) {
  const secrets = secretValues.filter((value) => typeof value === 'string' && value.length >= 4);
  const problems = [];
  const visit = (value, where) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${where}[${index}]`));
    } else if (value !== null && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (FORBIDDEN_KEYS.test(key)) problems.push(`clave sensible "${where}.${key}"`);
        visit(child, `${where}.${key}`);
      }
    } else if (typeof value === 'string') {
      if (FORBIDDEN_VALUES.some((pattern) => pattern.test(value))) problems.push(`valor con formato de secreto en ${where}`);
      if (secrets.some((secret) => value.includes(secret))) problems.push(`valor secreto en ${where}`);
    }
  };
  visit(manifest, '$');
  if (problems.length > 0) {
    throw new ManifestError(`El manifest contendría datos sensibles: ${problems.join('; ')}.`);
  }
}

/** Reemplaza formatos de secreto y los valores secretos indicados por "[omitido]". */
export function redact(text, secretValues = []) {
  let result = String(text);
  for (const secret of secretValues.filter((value) => typeof value === 'string' && value.length >= 4)) {
    result = result.split(secret).join('[omitido]');
  }
  return result
    .replace(/\$argon2[^\s,)'"]*/gi, '[omitido]')
    .replace(/\$2[aby]\$\d\d\$[^\s,)'"]*/g, '[omitido]')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[omitido]')
    .replace(/(postgres(?:ql)?:\/\/)[^\s@/]+@/gi, '$1[credenciales omitidas]@');
}

// Errores transitorios de Windows al renombrar: antivirus o sincronización de
// OneDrive bloquean el archivo un instante (visto en una corrida: EPERM).
const RETRYABLE_RENAME = new Set(['EPERM', 'EBUSY', 'EACCES']);

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** renameSync con reintentos acotados ante bloqueos transitorios; otros errores no se reintentan. */
export function renameWithRetry(from, to, { rename = renameSync, attempts = 8, delayMs = 50 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      rename(from, to);
      return attempt;
    } catch (error) {
      if (!RETRYABLE_RENAME.has(error?.code) || attempt >= attempts) throw error;
      sleepSync(delayMs * attempt);
    }
  }
}

/** `file` permite escribir en una ruta explícita (cleanup --manifest); por defecto, runs/<runId>/. */
export function writeManifest(manifest, { env = process.env, secretValues = [], file: target } = {}) {
  assertNoSecrets(manifest, secretValues);
  const file = target ? path.resolve(target) : manifestPath(manifest.runId, env);
  mkdirSync(path.dirname(file), { recursive: true });
  const next = { ...manifest, updatedAt: new Date().toISOString() };
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`, { encoding: 'utf8' });
  renameWithRetry(temporary, file);
  return next;
}

// Marcadores del manifest impreso por prepare --print-manifest. En un Cloud Run
// Job el manifest local se pierde con el contenedor; impreso, se recupera de
// los logs y run-profile --external-fixtures --manifest lo lee.
export const MANIFEST_BEGIN = '=====LOAD-MANIFEST-BEGIN=====';
export const MANIFEST_END = '=====LOAD-MANIFEST-END=====';

/** Bloque imprimible: marcador, el manifest en UNA línea JSON y marcador final. */
export function manifestPrintBlock(manifest, secretValues = []) {
  assertNoSecrets(manifest, secretValues);
  const line = redact(JSON.stringify(manifest), secretValues);
  return `${MANIFEST_BEGIN} ${manifest.runId}\n${line}\n${MANIFEST_END} ${manifest.runId}`;
}

function parseManifestLine(line) {
  const start = line?.indexOf('{') ?? -1;
  if (start < 0) return null;
  try {
    const manifest = JSON.parse(line.slice(start));
    return manifest && typeof manifest === 'object' && manifest.schemaVersion && manifest.runId ? manifest : null;
  } catch {
    return null;
  }
}

/**
 * Manifest a partir de un JSON o de un log que contiene el bloque impreso. Tolera
 * prefijos por línea (marcas de tiempo) y el orden inverso de `gcloud logging
 * read` (lo más reciente primero). Si hay varios bloques, toma el último.
 */
export function extractManifest(text) {
  const trimmed = String(text ?? '').trim();
  if (trimmed.startsWith('{')) {
    const manifest = parseManifestLine(trimmed);
    if (manifest) return manifest;
  }
  const lines = trimmed.split(/\r?\n/);
  let found = null;
  lines.forEach((line, index) => {
    if (!line.includes(MANIFEST_BEGIN)) return;
    found = parseManifestLine(lines[index + 1]) ?? parseManifestLine(lines[index - 1]) ?? found;
  });
  if (!found) {
    throw new ManifestError(`No se encontró un manifest: el archivo no es JSON ni contiene el bloque ${MANIFEST_BEGIN} de prepare --print-manifest.`);
  }
  return found;
}

export function manifestExists(runId, env = process.env) {
  return existsSync(manifestPath(runId, env));
}

export function readManifest(runId, env = process.env, { file: source } = {}) {
  const file = source ? path.resolve(source) : manifestPath(runId, env);
  if (!existsSync(file)) throw new ManifestError(`No existe el manifest de la corrida ${runId} (${file}).`);
  return JSON.parse(readFileSync(file, 'utf8'));
}
