/**
 * Acceso SQL para los fixtures de carga (SGO3-13 / SGO3-16), sin dependencias npm.
 *
 * Dos modos, elegidos con LOAD_DB_MODE:
 *   - compose (por defecto): `docker compose exec -T postgres psql`, igual que
 *     Fase2/scripts/lib/sgo2-harness.mjs. Variables: LOAD_COMPOSE_DIR (por
 *     defecto Fase2/), LOAD_COMPOSE_PROJECT (opcional, p. ej. sgo-diag),
 *     LOAD_COMPOSE_SERVICE (postgres), LOAD_COMPOSE_ENV_FILE (opcional; archivo
 *     de variables para interpolar el compose en lugar de Fase2/.env), DB_USER y
 *     DB_NAME (sgo).
 *   - url: psql contra DATABASE_URL. La URL se descompone en PGHOST, PGPORT,
 *     PGUSER, PGPASSWORD, PGDATABASE y PGSSLMODE en el entorno del proceso hijo,
 *     así la contraseña nunca aparece en la línea de comandos. Usa el binario
 *     LOAD_PSQL_BIN (psql) o, si se define LOAD_PSQL_DOCKER_IMAGE (p. ej.
 *     postgres:17-alpine), psql dentro de un contenedor efímero que recibe las
 *     variables PG* por nombre (`-e PGPASSWORD`), nunca por valor.
 *     LOAD_PSQL_DOCKER_NETWORK (opcional) une ese contenedor a una red Docker,
 *     por ejemplo la red interna de un proyecto compose.
 *
 * Parámetros: el SQL se envía por stdin y cada valor viaja como variable de psql
 * (`-v nombre=valor`) y se usa en el SQL como :'nombre'. psql lo cita como
 * literal de forma segura; los valores nunca se concatenan al texto SQL. Las
 * listas se pasan como JSON y se leen con :'nombre'::jsonb.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_COMPOSE_DIR = path.resolve(LIB_DIR, '..', '..', '..', '..', 'Fase2');
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const PARAM_NAME = /^[a-z][a-z0-9_]{0,62}$/;

export class DbError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DbError';
  }
}

/**
 * Convierte el objeto de parámetros en argumentos `-v nombre=valor` para psql.
 * Los nombres deben ir en minúsculas: así no chocan con las variables
 * especiales de psql (ON_ERROR_STOP, AUTOCOMMIT...), que van en mayúsculas.
 */
export function paramArgs(params = {}) {
  const args = [];
  for (const [name, value] of Object.entries(params)) {
    if (!PARAM_NAME.test(name)) {
      throw new DbError(`Nombre de parámetro SQL inválido: "${name}" (usa minúsculas, dígitos y guion bajo).`);
    }
    let text;
    if (typeof value === 'string') text = value;
    else if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new DbError(`El parámetro "${name}" no es un número finito.`);
      text = String(value);
    } else if (typeof value === 'bigint' || typeof value === 'boolean') text = String(value);
    else if (Array.isArray(value) || (value !== null && typeof value === 'object')) text = JSON.stringify(value);
    else throw new DbError(`El parámetro "${name}" es ${value === null ? 'null' : typeof value}; escribe NULL explícito en el SQL.`);
    if (text.includes('\0')) throw new DbError(`El parámetro "${name}" contiene un carácter nulo.`);
    args.push('-v', `${name}=${text}`);
  }
  return args;
}

/** Descompone DATABASE_URL en variables PG* (sin exponer la contraseña en argumentos). */
export function pgEnvFromUrl(databaseUrl) {
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new DbError('DATABASE_URL no es una URL válida.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new DbError('DATABASE_URL debe empezar por postgres:// o postgresql://.');
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!url.hostname || !url.username || !database) {
    throw new DbError('DATABASE_URL debe incluir host, usuario y nombre de base de datos.');
  }
  const pgEnv = {
    PGHOST: decodeURIComponent(url.hostname.replace(/^\[(.*)\]$/, '$1')),
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGDATABASE: database,
  };
  if (url.password) pgEnv.PGPASSWORD = decodeURIComponent(url.password);
  const sslmode = url.searchParams.get('sslmode');
  if (sslmode) pgEnv.PGSSLMODE = sslmode;
  return pgEnv;
}

// Opciones comunes: sin psqlrc, silencioso, salida sin formato, error = salida != 0,
// todo el script en una sola transacción y lectura del SQL por stdin.
const PSQL_OPTIONS = ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-f', '-'];

/**
 * Construye el comando según el modo. Devuelve { command, args, cwd, env, describe }.
 * `describe` es un texto sin secretos para mensajes y reportes.
 */
export function buildInvocation(env = process.env) {
  const mode = (env.LOAD_DB_MODE ?? 'compose').trim().toLowerCase();

  if (mode === 'compose') {
    const cwd = env.LOAD_COMPOSE_DIR ? path.resolve(env.LOAD_COMPOSE_DIR) : DEFAULT_COMPOSE_DIR;
    const project = env.LOAD_COMPOSE_PROJECT?.trim();
    const envFile = env.LOAD_COMPOSE_ENV_FILE?.trim();
    const service = env.LOAD_COMPOSE_SERVICE?.trim() || 'postgres';
    const user = env.DB_USER?.trim() || 'sgo';
    const database = env.DB_NAME?.trim() || 'sgo';
    return {
      mode,
      command: 'docker',
      args: [
        'compose', ...(project ? ['-p', project] : []), ...(envFile ? ['--env-file', path.resolve(envFile)] : []),
        'exec', '-T', '-e', 'PGCLIENTENCODING=UTF8', service,
        'psql', '-U', user, '-d', database,
      ],
      cwd,
      env: { ...env },
      dbHost: null,
      describe: `compose${project ? ` -p ${project}` : ''} servicio ${service}, base ${database}`,
    };
  }

  if (mode === 'url') {
    if (!env.DATABASE_URL) throw new DbError('LOAD_DB_MODE=url requiere DATABASE_URL.');
    const pgEnv = { ...pgEnvFromUrl(env.DATABASE_URL), PGCLIENTENCODING: 'UTF8' };
    // El proceso hijo no necesita DATABASE_URL: solo las variables PG*.
    const childEnv = { ...env, ...pgEnv };
    delete childEnv.DATABASE_URL;
    const describe = `url ${pgEnv.PGHOST}:${pgEnv.PGPORT}/${pgEnv.PGDATABASE}`;
    const image = env.LOAD_PSQL_DOCKER_IMAGE?.trim();
    const network = env.LOAD_PSQL_DOCKER_NETWORK?.trim();
    if (image) {
      return {
        mode,
        command: 'docker',
        args: [
          'run', '--rm', '-i', '--add-host=host.docker.internal:host-gateway',
          ...(network ? ['--network', network] : []),
          ...Object.keys(pgEnv).flatMap((name) => ['-e', name]),
          image, 'psql',
        ],
        cwd: process.cwd(),
        env: childEnv,
        dbHost: pgEnv.PGHOST,
        describe: `${describe} (psql en ${image})`,
      };
    }
    return {
      mode,
      command: env.LOAD_PSQL_BIN?.trim() || 'psql',
      args: [],
      cwd: process.cwd(),
      env: childEnv,
      dbHost: pgEnv.PGHOST,
      describe,
    };
  }

  throw new DbError(`LOAD_DB_MODE="${mode}" no es válido: usa compose o url.`);
}

/**
 * Quita de un error de PostgreSQL lo que puede traer datos de filas: las líneas
 * "DETAIL: Failing row contains (...)" / "Key (...)=(...)" y cualquier hash.
 * Así un fallo al insertar usuarios no expone el hash copiado.
 */
export function redactSqlError(text) {
  return String(text)
    .split(/\r?\n/)
    .map((line) => (/^\s*DETAIL:/.test(line) ? '  DETAIL: [omitido por seguridad]' : line))
    .join('\n')
    .replace(/\$argon2[^\s,)'"]*/gi, '[hash omitido]')
    .replace(/\$2[aby]\$\d\d\$[^\s,)'"]*/g, '[hash omitido]');
}

function run(invocation, sqlText, params) {
  const result = spawnSync(invocation.command, [...invocation.args, ...PSQL_OPTIONS, ...paramArgs(params)], {
    cwd: invocation.cwd,
    env: invocation.env,
    input: sqlText,
    encoding: 'utf8',
    maxBuffer: MAX_OUTPUT_BYTES,
    windowsHide: true,
  });
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new DbError(
        `No se encontró "${invocation.command}". En modo url instala el cliente psql, `
        + 'indica su ruta con LOAD_PSQL_BIN o define LOAD_PSQL_DOCKER_IMAGE=postgres:17-alpine.',
      );
    }
    throw new DbError(`No se pudo ejecutar SQL (${invocation.describe}): ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = redactSqlError(result.stderr || '').trim().slice(0, 2000);
    throw new DbError(`SQL falló (${invocation.describe}), código ${result.status}: ${detail}`);
  }
  return result.stdout;
}

/**
 * Crea el cliente SQL. Métodos:
 *   - query(sql, params): una sola sentencia SELECT, o INSERT/UPDATE/DELETE con
 *     RETURNING; devuelve las filas como objetos (vía json_agg, conserva NULL y tipos JSON).
 *   - exec(sql, params): script sin resultado, en una sola transacción.
 *   - scriptJson(sql, params): script en una sola transacción cuya última
 *     sentencia devuelve un único valor jsonb (una línea); se devuelve ya
 *     parseado. Sirve para sentencias con CTE que modifican datos y para
 *     bloqueos previos (SELECT ... FOR UPDATE), cuya salida se descarta.
 */
export function createDb(env = process.env) {
  const invocation = buildInvocation(env);
  return {
    mode: invocation.mode,
    describe: invocation.describe,
    dbHost: invocation.dbHost,
    query(sqlText, params = {}) {
      const statement = String(sqlText).trim().replace(/;+\s*$/, '');
      if (!statement) throw new DbError('query() recibió SQL vacío.');
      if (statement.includes(';')) {
        throw new DbError('query() admite una sola sentencia; usa exec() para scripts.');
      }
      const wrapped = `WITH q AS (\n${statement}\n)\nSELECT coalesce(json_agg(q), '[]'::json) FROM q;\n`;
      const out = run(invocation, wrapped, params).trim();
      try {
        return JSON.parse(out);
      } catch {
        throw new DbError(`Respuesta SQL inesperada (${invocation.describe}): no es JSON.`);
      }
    },
    exec(sqlText, params = {}) {
      run(invocation, `${String(sqlText).trim()}\n`, params);
    },
    scriptJson(sqlText, params = {}) {
      const out = run(invocation, `${String(sqlText).trim()}\n`, params);
      const last = out.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).at(-1);
      try {
        return JSON.parse(last);
      } catch {
        throw new DbError(`Respuesta SQL inesperada (${invocation.describe}): la última línea no es JSON.`);
      }
    },
  };
}
