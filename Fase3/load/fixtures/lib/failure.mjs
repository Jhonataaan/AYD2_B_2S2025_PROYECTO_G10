/**
 * Manejo de un prepare fallido, separado de prepare.mjs para poder probarlo
 * con una base simulada.
 *
 * Pasos: marca el paso como fallido, desactiva best-effort los SKU/productos ya
 * creados, guarda el manifest con status "failed" y relanza SIEMPRE el error
 * original. Si la desactivación también falla, su mensaje (redactado) queda en
 * failureCleanup.error y no reemplaza al error original.
 */
import { deactivateRunFixtures } from './cleanup-core.mjs';
import { redact } from './manifest.mjs';

/**
 * @param {object} input
 * @param {Error} input.error error original del prepare
 * @param {object} input.db cliente SQL (lib/db.mjs) o simulado
 * @param {string} input.runId
 * @param {Array} input.steps pasos del manifest (se marca el último si quedó "started")
 * @param {string[]} input.secretValues valores que nunca deben aparecer en manifest ni consola
 * @param {(changes: object) => void} input.save escribe el manifest con los cambios
 * @param {(line: string) => void} [input.log] salida de diagnóstico (por defecto console.error)
 * @param {Function} [input.deactivate] desactivación (inyectable en pruebas)
 * @returns {never} siempre lanza el error original
 */
export function handlePrepareFailure({
  error,
  db,
  runId,
  steps,
  secretValues,
  save,
  log = (line) => console.error(line),
  deactivate = deactivateRunFixtures,
}) {
  const failed = steps.at(-1);
  if (failed?.status === 'started') failed.status = 'failed';
  const step = failed?.name ?? null;
  const message = redact(error.message, secretValues);

  // Best-effort: que los productos de una corrida fallida no queden visibles.
  let failureCleanup;
  try {
    failureCleanup = deactivate(db, runId);
    log(`  SKU desactivados tras el fallo: ${failureCleanup.skus.deactivated}; productos: ${failureCleanup.products.deactivated}`);
  } catch (cleanupError) {
    failureCleanup = { error: redact(cleanupError.message, secretValues) };
    log(`  No se pudieron desactivar los SKU tras el fallo: ${failureCleanup.error}`);
  }

  try {
    save({ status: 'failed', error: { step, message }, failureCleanup });
  } catch {
    // Si algún mensaje aún no pasara la revisión de secretos, se guarda sin él:
    // lo importante es conservar lo creado para que cleanup pueda deshacerlo.
    save({
      status: 'failed',
      error: { step, message: '[omitido: el mensaje no pasó la revisión de secretos]' },
      failureCleanup: { omitted: true },
    });
  }
  log(`Corrida ${runId} falló en "${step}".`);
  log(`Para deshacer lo creado: node Fase3/load/fixtures/cleanup.mjs --run-id ${runId}`);
  throw error;
}
