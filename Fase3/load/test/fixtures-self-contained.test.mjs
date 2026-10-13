// fixtures/ debe ser autocontenido: la imagen del Job de staging solo copia
// Fase3/load/fixtures (ver fixtures/Dockerfile). Estas pruebas viven fuera de
// fixtures/ para poder comparar con k6/lib sin romper esa regla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtinModules } from 'node:module';
import { checkoutBody as fixturesCheckoutBody, paymentBody as fixturesPaymentBody } from '../fixtures/lib/request-bodies.mjs';
import { checkoutBody as k6CheckoutBody, paymentBody as k6PaymentBody } from '../k6/lib/run-data.js';

const FIXTURES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const IMPORT = /(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

function moduleFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return moduleFiles(full);
    return /\.(mjs|js)$/.test(entry.name) ? [full] : [];
  });
}

/** Importaciones que salen de fixtures/ o que no son módulos integrados de Node. */
function foreignImports(file) {
  const source = readFileSync(file, 'utf8');
  const problems = [];
  for (const match of source.matchAll(IMPORT)) {
    const specifier = match[1] ?? match[2];
    if (specifier.startsWith('.')) {
      const resolved = path.resolve(path.dirname(file), specifier);
      if (!resolved.startsWith(FIXTURES_DIR + path.sep)) problems.push(`${specifier} (sale de fixtures/)`);
    } else if (!specifier.startsWith('node:') && !builtinModules.includes(specifier)) {
      problems.push(`${specifier} (paquete externo)`);
    }
  }
  return problems;
}

test('ningún archivo de fixtures/ importa fuera de su carpeta ni paquetes externos', () => {
  const files = moduleFiles(FIXTURES_DIR);
  assert.ok(files.length > 10, 'se esperaban los módulos de fixtures/');
  const problems = files.flatMap((file) => foreignImports(file).map((problem) => `${path.relative(FIXTURES_DIR, file)}: ${problem}`));
  assert.deepEqual(problems, []);
});

test('el detector reconoce una importación que sale de la carpeta', () => {
  // warmup.mjs antes de esta corrección: importaba de k6/lib.
  const before = "import { checkoutBody } from '../../k6/lib/run-data.js';\n";
  const probe = path.join(FIXTURES_DIR, 'lib', 'sonda.mjs');
  const specifiers = [...before.matchAll(IMPORT)].map((match) => match[1] ?? match[2]);
  assert.deepEqual(specifiers, ['../../k6/lib/run-data.js']);
  assert.ok(!path.resolve(path.dirname(probe), specifiers[0]).startsWith(FIXTURES_DIR + path.sep));
});

test('checkoutBody de fixtures coincide con el de k6 para ambas modalidades', () => {
  for (const mode of ['PAYKLIK', 'CREDIT_30_DAYS']) {
    for (const location of ['STORE-01', 'DC-01']) {
      assert.deepEqual(fixturesCheckoutBody(mode, location), k6CheckoutBody(mode, location));
    }
  }
});

test('paymentBody de fixtures coincide con el de k6', () => {
  assert.deepEqual(fixturesPaymentBody(), k6PaymentBody());
});
