#!/usr/bin/env node
/**
 * Verificación de consistencia de una corrida (contrato, sección 3: C1 a C12).
 * run-profile la ejecuta sola, tras la espera de decisiones y antes del cleanup;
 * este script permite repetirla a mano mientras los datos sigan en la base.
 *
 * Uso:
 *   node Fase3/load/verify.mjs --run-id <id> [--manifest <ruta>] [--k6-summary <ruta>]
 *
 * Sin --k6-summary se usa runs/<id>/k6-summary.json si existe (C1 lo necesita).
 * Necesita la salvaguarda (TARGET_URL, LOAD_ALLOWED_HOSTS, LOAD_TEST_CONFIRM,
 * LOAD_TARGET_ENV) y el acceso SQL de lib/db.mjs. Solo lee: no modifica datos.
 * Vive fuera de fixtures/ porque lee esquemas (órdenes, pagos, crédito, outbox)
 * a los que el usuario SQL del Job de fixtures de staging no tiene acceso.
 * Código de salida 1 si algún chequeo queda en FALLA.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { assertSafeTarget, GuardError } from './fixtures/lib/guard.mjs';
import { createDb, DbError } from './fixtures/lib/db.mjs';
import { assertRunId, PlanError } from './fixtures/lib/plan.mjs';
import { ManifestError, readManifest, redact, runsDir } from './fixtures/lib/manifest.mjs';
import { runVerify, verifyText } from './lib/verify.mjs';

const env = process.env;

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: { 'run-id': { type: 'string' }, manifest: { type: 'string' }, 'k6-summary': { type: 'string' } },
    strict: true,
  });
  const runId = assertRunId(values['run-id']);
  const db = createDb(env);
  assertSafeTarget(env, { extraHosts: db.dbHost ? [db.dbHost] : [] });
  const manifest = readManifest(runId, env, { file: values.manifest });
  const summaryFile = values['k6-summary'] ?? path.join(runsDir(env), runId, 'k6-summary.json');
  const exported = existsSync(summaryFile) ? JSON.parse(readFileSync(summaryFile, 'utf8')) : null;
  const report = runVerify(db, { runId, manifest, exported });
  console.log(verifyText(report));
  if (!report.ok) process.exitCode = 1;
}

main().catch((error) => {
  const known = [GuardError, DbError, PlanError, ManifestError].some((type) => error instanceof type);
  const secrets = [env.LOAD_STOCK_PASSWORD, env.LOAD_CLIENT_PASSWORD, env.DB_PASSWORD].filter(Boolean);
  console.error(redact(known ? error.message : error.stack, secrets));
  process.exitCode = 1;
});
