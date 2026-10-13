/**
 * Salvaguarda de destino para el harness de carga (SGO3-13 / SGO3-16).
 *
 * Antes de crear datos o enviar carga se exige, todo a la vez:
 *   - TARGET_URL: URL http(s) de la API destino (por ejemplo http://localhost:8080/api).
 *   - LOAD_ALLOWED_HOSTS: lista separada por comas de hostnames permitidos
 *     (coincidencia exacta, sin comodines).
 *   - LOAD_TEST_CONFIRM: debe ser exactamente el hostname destino, para que la
 *     confirmación no se pueda reutilizar contra otro entorno.
 *   - LOAD_TARGET_ENV: tipo de entorno declarado. Lista blanca: local, dev,
 *     staging o test. Cualquier otro valor (incluida producción) se rechaza.
 * Si además se usa una base remota, su host también debe estar en la lista.
 *
 * Es un módulo puro (sin efectos): recibe las variables y lanza GuardError con
 * todos los problemas encontrados, para corregirlos en un solo intento.
 */

export class GuardError extends Error {
  constructor(problems) {
    super(
      'Salvaguarda de destino: la corrida se detiene antes de tocar datos.\n'
      + problems.map((problem) => `  - ${problem}`).join('\n'),
    );
    this.name = 'GuardError';
    this.problems = problems;
  }
}

// Únicos valores de LOAD_TARGET_ENV aceptados: entornos no productivos.
export const ALLOWED_TARGET_ENVS = Object.freeze(['local', 'dev', 'staging', 'test']);

/** Normaliza un hostname: minúsculas, sin corchetes de IPv6 ni punto final. */
export function normalizeHost(host) {
  return String(host ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, '$1')
    .replace(/\.$/, '');
}

export function parseAllowedHosts(raw) {
  return String(raw ?? '')
    .split(',')
    .map(normalizeHost)
    .filter(Boolean);
}

/**
 * Valida el destino. Devuelve { hostname, targetUrl, targetEnv } si es seguro.
 * @param {object} env variables de entorno (por defecto process.env)
 * @param {object} [options]
 * @param {string[]} [options.extraHosts] otros hosts que también deben estar permitidos (p. ej. la base remota)
 */
export function assertSafeTarget(env = process.env, { extraHosts = [] } = {}) {
  const problems = [];

  let hostname = null;
  let targetUrl = null;
  const rawTarget = env.TARGET_URL?.trim();
  if (!rawTarget) {
    problems.push('Falta TARGET_URL: define la URL de la API destino, por ejemplo http://localhost:8080/api.');
  } else {
    try {
      const url = new URL(rawTarget);
      if (!['http:', 'https:'].includes(url.protocol)) {
        problems.push(`TARGET_URL debe usar http o https (recibido: ${url.protocol}).`);
      } else if (url.username || url.password) {
        problems.push('TARGET_URL no debe incluir usuario ni contraseña.');
      } else {
        hostname = normalizeHost(url.hostname);
        targetUrl = rawTarget.replace(/\/+$/, '');
      }
    } catch {
      problems.push('TARGET_URL no es una URL válida.');
    }
  }

  const allowed = parseAllowedHosts(env.LOAD_ALLOWED_HOSTS);
  if (allowed.length === 0) {
    problems.push('Falta LOAD_ALLOWED_HOSTS: lista separada por comas de los hostnames permitidos (por ejemplo localhost,127.0.0.1).');
  } else if (hostname && !allowed.includes(hostname)) {
    problems.push(`El host destino "${hostname}" no está en LOAD_ALLOWED_HOSTS.`);
  }

  for (const extra of extraHosts.map(normalizeHost).filter(Boolean)) {
    if (allowed.length > 0 && !allowed.includes(extra)) {
      problems.push(`El host de base de datos "${extra}" no está en LOAD_ALLOWED_HOSTS.`);
    }
  }

  const confirm = normalizeHost(env.LOAD_TEST_CONFIRM);
  if (!confirm) {
    problems.push(`Falta LOAD_TEST_CONFIRM: debe ser exactamente el hostname destino${hostname ? ` ("${hostname}")` : ''}.`);
  } else if (hostname && confirm !== hostname) {
    problems.push(`LOAD_TEST_CONFIRM ("${confirm}") no coincide con el hostname destino ("${hostname}").`);
  }

  const targetEnv = String(env.LOAD_TARGET_ENV ?? '').trim().toLowerCase();
  if (!targetEnv) {
    problems.push(`Falta LOAD_TARGET_ENV: declara el tipo de entorno (${ALLOWED_TARGET_ENVS.join(', ')}).`);
  } else if (!ALLOWED_TARGET_ENVS.includes(targetEnv)) {
    problems.push(
      `LOAD_TARGET_ENV="${targetEnv}" no está permitido: usa ${ALLOWED_TARGET_ENVS.join(', ')}. `
      + 'El harness de carga no se ejecuta contra producción ni contra entornos no declarados.',
    );
  }

  if (problems.length > 0) throw new GuardError(problems);
  return { hostname, targetUrl, targetEnv };
}
