/**
 * Configuración efectiva del servidor durante la corrida, para el resumen.
 *
 * Solo en modo compose: se lee con `docker compose exec` del worker y de la API
 * una LISTA BLANCA de variables no secretas (ERP_EXPORT_INTERVAL_MS, CREDIT_*,
 * JWT_ACCESS_TTL_SECONDS). Nunca se leen ni se imprimen otras variables. En modo
 * url (entornos remotos) no hay acceso al proceso: se marca como no disponible.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { DEFAULT_COMPOSE_DIR } from '../fixtures/lib/db.mjs';

export const CONFIG_NAME = /^(CREDIT_[A-Z0-9_]+|ERP_EXPORT_INTERVAL_MS|JWT_ACCESS_TTL_SECONDS)$/;
const SERVICES = ['worker', 'api'];

// Corre dentro del contenedor: filtra por la lista blanca y devuelve JSON.
const PRINT_ALLOWED = `const re=new RegExp(process.argv[1]);const out={};`
  + `for(const [k,v] of Object.entries(process.env)){if(re.test(k))out[k]=v;}`
  + `process.stdout.write(JSON.stringify(out));`;

/** Filtra un objeto de variables por la lista blanca (defensa también del lado de Node). */
export function allowedOnly(variables) {
  return Object.fromEntries(Object.entries(variables ?? {}).filter(([name]) => CONFIG_NAME.test(name)).sort(([a], [b]) => a.localeCompare(b)));
}

export function readRuntimeConfig(env = process.env, { spawn = spawnSync } = {}) {
  const mode = (env.LOAD_DB_MODE ?? 'compose').trim().toLowerCase();
  if (mode !== 'compose') {
    return { available: false, reason: `modo ${mode}: la configuración del servidor no es accesible; regístrala a mano en el reporte.` };
  }
  const cwd = env.LOAD_COMPOSE_DIR ? path.resolve(env.LOAD_COMPOSE_DIR) : DEFAULT_COMPOSE_DIR;
  const base = ['compose'];
  if (env.LOAD_COMPOSE_PROJECT?.trim()) base.push('-p', env.LOAD_COMPOSE_PROJECT.trim());
  if (env.LOAD_COMPOSE_ENV_FILE?.trim()) base.push('--env-file', path.resolve(env.LOAD_COMPOSE_ENV_FILE.trim()));
  const services = {};
  for (const service of SERVICES) {
    const result = spawn('docker', [...base, 'exec', '-T', service, 'node', '-e', PRINT_ALLOWED, CONFIG_NAME.source], {
      cwd, encoding: 'utf8', timeout: 60_000,
    });
    if (result.status !== 0) {
      services[service] = { error: `no se pudo leer (código ${result.status ?? 'sin código'})` };
      continue;
    }
    try {
      services[service] = allowedOnly(JSON.parse(result.stdout));
    } catch {
      services[service] = { error: 'respuesta no JSON' };
    }
  }
  return { available: true, services };
}
