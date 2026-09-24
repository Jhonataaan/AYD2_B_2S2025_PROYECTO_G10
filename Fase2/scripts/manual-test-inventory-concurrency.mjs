#!/usr/bin/env node
/**
 * Script descartable de validación manual para SGO2-8.
 *
 * Dispara N solicitudes OUTBOUND concurrentes reales contra
 * POST /inventory/movements para el mismo SKU+ubicación, con demanda total
 * mayor al físico disponible, y confirma contra Postgres real que:
 *   - El SELECT ... FOR UPDATE serializa las solicitudes concurrentes.
 *   - Exactamente floor(physical/quantity) solicitudes tienen éxito.
 *   - El resto se rechaza con 409 INSUFFICIENT_PHYSICAL_STOCK.
 *   - El saldo final nunca queda negativo.
 *
 * Uso (con el stack de docker compose arriba: postgres, migrate, api, web, nginx):
 *   node scripts/manual-test-inventory-concurrency.mjs
 *
 * No es la suite de 100 clientes de SGO2-12; es una prueba mínima para
 * validar hoy, contra Postgres real, el mecanismo de locking de SGO2-8.
 */

const BASE_URL = process.env.SGO_BASE_URL ?? 'http://localhost:8080/api';
const SKU = process.env.SGO_TEST_SKU ?? 'AIR-55L-BLK';
const LOCATION_ID = process.env.SGO_TEST_LOCATION ?? 'STORE-01';
const CONCURRENT_REQUESTS = 5;
const OUTBOUND_QUANTITY = 3;

async function login() {
  const response = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: 'inventario@megastore.com',
      password: '123456',
    }),
  });
  if (!response.ok) {
    throw new Error(`Login falló: ${response.status} ${await response.text()}`);
  }
  const body = await response.json();
  return body.accessToken;
}

async function getBalance(token) {
  const response = await fetch(
    `${BASE_URL}/inventory/${encodeURIComponent(SKU)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) {
    throw new Error(`GET disponibilidad falló: ${response.status}`);
  }
  const body = await response.json();
  return body.balances.find((b) => b.location.id === LOCATION_ID);
}

async function seedKnownStock(token, target = 10) {
  const current = await getBalance(token);
  const delta = target - current.physical;
  if (delta === 0) return;

  const adjust = await fetch(`${BASE_URL}/inventory/movements`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `concurrency-fix-${SKU}-${LOCATION_ID}-${Date.now()}`,
    },
    body: JSON.stringify({
      skuId: SKU,
      locationId: LOCATION_ID,
      type: 'ADJUSTMENT',
      quantity: delta,
      reason: `Fijar físico conocido en ${target} antes de la prueba de concurrencia`,
    }),
  });
  if (!adjust.ok) {
    throw new Error(`No se pudo fijar el físico inicial: ${adjust.status} ${await adjust.text()}`);
  }
}

async function fireOutbound(token, index) {
  const response = await fetch(`${BASE_URL}/inventory/movements`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `concurrency-test-${SKU}-${LOCATION_ID}-${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
    },
    body: JSON.stringify({
      skuId: SKU,
      locationId: LOCATION_ID,
      type: 'OUTBOUND',
      quantity: OUTBOUND_QUANTITY,
      reason: `Prueba de concurrencia manual SGO2-8 #${index}`,
    }),
  });
  const body = await response.json().catch(() => null);
  return { index, status: response.status, ok: response.ok, body };
}

async function main() {
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`SKU: ${SKU}  Ubicación: ${LOCATION_ID}`);

  const token = await login();
  console.log('Login OK como inventario@megastore.com (rol INVENTORY).');

  // Estado ANTES: ADJUSTMENT determinista no es lo más limpio para un
  // reporte de auditoría, pero este script es descartable y solo necesita
  // un físico conocido y reproducible antes de la carrera.
  await seedKnownStock(token);
  const before = await getBalance(token);
  console.log('\n=== Saldo ANTES de la concurrencia ===');
  console.log(before);

  const totalDemand = CONCURRENT_REQUESTS * OUTBOUND_QUANTITY;
  console.log(
    `\nDisparando ${CONCURRENT_REQUESTS} OUTBOUND concurrentes de ${OUTBOUND_QUANTITY} unidades cada uno ` +
      `(demanda total ${totalDemand} contra físico=${before.physical}).`,
  );

  const results = await Promise.all(
    Array.from({ length: CONCURRENT_REQUESTS }, (_, i) => fireOutbound(token, i + 1)),
  );

  console.log('\n=== Resultado de cada solicitud concurrente ===');
  for (const r of results) {
    if (r.ok) {
      console.log(
        `  #${r.index}: ACEPTADO  (status ${r.status})  physicalAfter=${r.body.physicalAfter}`,
      );
    } else {
      console.log(
        `  #${r.index}: RECHAZADO (status ${r.status})  detail="${r.body?.detail ?? JSON.stringify(r.body)}"`,
      );
    }
  }

  const accepted = results.filter((r) => r.ok);
  const rejected = results.filter((r) => !r.ok);
  const after = await getBalance(token);

  console.log('\n=== Saldo DESPUÉS de la concurrencia ===');
  console.log(after);

  const expectedAccepted = Math.floor(before.physical / OUTBOUND_QUANTITY);
  const expectedPhysical = before.physical - expectedAccepted * OUTBOUND_QUANTITY;

  console.log('\n=== Verificación ===');
  console.log(`Aceptadas: ${accepted.length} (esperado: ${expectedAccepted})`);
  console.log(`Rechazadas: ${rejected.length} (esperado: ${CONCURRENT_REQUESTS - expectedAccepted})`);
  console.log(`Físico final: ${after.physical} (esperado: ${expectedPhysical})`);
  console.log(`Reservado final: ${after.reserved}`);
  console.log(`Disponible final: ${after.available}`);

  const allChecksPass =
    accepted.length === expectedAccepted &&
    after.physical === expectedPhysical &&
    after.physical >= 0 &&
    after.reserved >= 0 &&
    after.available >= 0;

  console.log(
    allChecksPass
      ? '\n✅ RESULTADO: el locking evitó sobreventa y el saldo nunca quedó negativo.'
      : '\n❌ RESULTADO: algo no coincide con lo esperado, revisar arriba.',
  );

  process.exit(allChecksPass ? 0 : 1);
}

main().catch((error) => {
  console.error('Error ejecutando el script:', error);
  process.exit(1);
});
