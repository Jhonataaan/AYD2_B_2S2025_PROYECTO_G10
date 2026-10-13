#!/usr/bin/env node
/**
 * Limpieza idempotente de los fixtures de una corrida de carga (SGO3-13 / SGO3-16).
 *
 * Uso:
 *   node Fase3/load/fixtures/cleanup.mjs --run-id <id> [--manifest <ruta>]
 *
 * Por defecto hace el mínimo obligatorio, solo sobre datos de ese run-id:
 *   1. Libera las reservas ACTIVE de los clientes de la corrida (misma
 *      semántica que la API: RELEASED, o EXPIRED si ya vencieron).
 *   2. Desactiva sus productos y SKU (active = false): dejan de verse en el catálogo.
 *   3. Desactiva sus clientes (is_active = false) y revoca sus sesiones de
 *      refresh: ya no pueden iniciar sesión ni renovar tokens.
 * No borra usuarios, órdenes, pagos, facturas ni solicitudes de crédito (ver --purge).
 *
 * No necesita el manifest: identifica los datos por criterios exactos derivados
 * del run-id (lib/cleanup-core.mjs). Si el manifest existe, comprueba que sea de
 * la misma corrida y del mismo destino, y le añade el resultado de la limpieza.
 *
 * Se puede ejecutar las veces que haga falta: lo ya limpio se reporta como tal.
 * Pasa por la misma salvaguarda de destino que prepare.mjs.
 */
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { assertSafeTarget, GuardError } from './lib/guard.mjs';
import { createDb, DbError } from './lib/db.mjs';
import { assertRunId, PlanError } from './lib/plan.mjs';
import { manifestPath, ManifestError, readManifest, redact, writeManifest } from './lib/manifest.mjs';
import { deactivateRunFixtures, deactivateRunUsers, releaseRunReservations, runStockSnapshot } from './lib/cleanup-core.mjs';

const env = process.env;
const secretValues = () => [env.LOAD_STOCK_PASSWORD, env.LOAD_CLIENT_PASSWORD, env.DB_PASSWORD].filter(Boolean);

class CleanupError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CleanupError';
  }
}

function readOptions(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      'run-id': { type: 'string' },
      manifest: { type: 'string' },
      purge: { type: 'boolean', default: false },
    },
    strict: true,
  });
  if (!values['run-id']) throw new PlanError('Falta --run-id.');
  return { runId: assertRunId(values['run-id']), manifestFile: values.manifest, purge: values.purge };
}

/** Lee el manifest si existe; si se pasó --manifest, debe existir. */
function loadManifest(runId, manifestFile, target) {
  const file = manifestFile ?? manifestPath(runId, env);
  if (!existsSync(file)) {
    if (manifestFile) throw new CleanupError(`No existe el manifest indicado: ${manifestFile}.`);
    return { manifest: null, file };
  }
  const manifest = readManifest(runId, env, { file });
  if (manifest.runId !== runId) {
    throw new CleanupError(`El manifest ${file} es de la corrida ${manifest.runId}, no de ${runId}.`);
  }
  if (manifest.target?.hostname && manifest.target.hostname !== target.hostname) {
    throw new CleanupError(
      `El manifest se creó contra "${manifest.target.hostname}" y el destino actual es "${target.hostname}": no se limpia otro entorno.`,
    );
  }
  return { manifest, file };
}

function printSummary(runId, reservations, fixtures, users, stock) {
  console.log(`Limpieza de la corrida ${runId}:`);
  console.log(`  clientes de la corrida encontrados: ${reservations.runUsers}`);
  console.log(`  reservas liberadas ahora: ${reservations.released} (vencidas marcadas EXPIRED: ${reservations.expired}), unidades devueltas: ${reservations.unitsReleased}; ya cerradas antes: ${reservations.alreadyClosed}`);
  if (reservations.foreignActiveOnRunSkus > 0) {
    console.log(`  AVISO: ${reservations.foreignActiveOnRunSkus} reserva(s) activa(s) de clientes ajenos sobre SKU de la corrida; no se tocan.`);
  }
  console.log(`  SKU: ${fixtures.skus.found} encontrados, ${fixtures.skus.deactivated} desactivados ahora, ${fixtures.skus.alreadyInactive} ya estaban inactivos`);
  console.log(`  productos: ${fixtures.products.found} encontrados, ${fixtures.products.deactivated} desactivados ahora, ${fixtures.products.alreadyInactive} ya estaban inactivos`);
  console.log(`  clientes: ${users.found} encontrados, ${users.deactivated} desactivados ahora, ${users.alreadyInactive} ya estaban inactivos; sesiones revocadas ahora: ${users.sessionsRevoked}`);
  for (const row of stock) {
    console.log(`  saldo ${row.code}@${row.location_id ?? '-'}: físico ${row.physical ?? 0}, reservado ${row.reserved ?? 0} (activas ${row.active_reserved ?? 0} + consumidas sin despachar ${row.consumed_pending_fulfillment ?? 0}), disponible ${row.available ?? 0}, coherente: ${row.coherent ? 'sí' : 'NO'}`);
  }
}

async function main() {
  const options = readOptions(process.argv.slice(2));
  if (options.purge) {
    throw new CleanupError('--purge aún no está implementado: el borrado de usuarios, órdenes, pagos y facturas está pendiente de decisión. No se hizo ningún cambio.');
  }
  const db = createDb(env);
  const target = assertSafeTarget(env, { extraHosts: db.dbHost ? [db.dbHost] : [] });
  const { manifest, file } = loadManifest(options.runId, options.manifestFile, target);
  if (!manifest) console.log(`Sin manifest (${file}): se usan los criterios exactos del run-id.`);

  const reservations = releaseRunReservations(db, options.runId);
  const fixtures = deactivateRunFixtures(db, options.runId);
  const users = deactivateRunUsers(db, options.runId);
  const stock = runStockSnapshot(db, options.runId);
  printSummary(options.runId, reservations, fixtures, users, stock);

  if (manifest) {
    const cleanups = [...(manifest.cleanups ?? []), { at: new Date().toISOString(), reservations, fixtures, users }];
    writeManifest({ ...manifest, status: 'cleaned', cleanups }, { env, secretValues: secretValues(), file });
    console.log(`  manifest actualizado: ${file}`);
  }
  if (stock.some((row) => !row.coherent)) {
    throw new CleanupError('Hay saldos incoherentes en los SKU de la corrida (reservado distinto de reservas activas + consumidas sin despachar, o mayor que el físico); revisar antes de reutilizar los datos.');
  }
}

main().catch((error) => {
  const known = [GuardError, DbError, PlanError, ManifestError, CleanupError].some((type) => error instanceof type);
  console.error(redact(known ? error.message : error.stack, secretValues()));
  process.exitCode = 1;
});
