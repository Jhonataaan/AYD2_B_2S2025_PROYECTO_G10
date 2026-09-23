#!/usr/bin/env node
/**
 * Script descartable de validación manual para SGO2-9.
 *
 * Dispara 100 solicitudes POST /reservations concurrentes reales para el
 * mismo SKU (1 unidad cada una) contra un físico conocido de 10 unidades, y
 * confirma contra Postgres/API reales que:
 *   - El locking ordenado por sku_id serializa las reservas concurrentes.
 *   - Exactamente 10 solicitudes tienen éxito (una por unidad disponible).
 *   - El resto se rechaza con 409 INSUFFICIENT_STOCK.
 *   - "reserved" queda en 10 y nunca supera "physical" (cero sobreventa).
 *
 * Uso (con el stack de docker compose arriba: postgres, migrate, api, web, nginx):
 *   node scripts/manual-test-reservation-concurrency.mjs
 *
 * No es la suite de 100 clientes de SGO2-12; es una prueba mínima para
 * validar hoy, contra Postgres real, el mecanismo de locking de SGO2-9.
 */

const BASE_URL = process.env.SGO_BASE_URL ?? 'http://localhost:8080/api';
const SKU = process.env.SGO_TEST_SKU ?? 'AIR-55L-BLK';
const LOCATION_ID = process.env.SGO_TEST_LOCATION ?? 'STORE-01';
const CONCURRENT_REQUESTS = 100;
const RESERVE_QUANTITY = 1;
const TARGET_PHYSICAL = 10;

async function login(identifier, password) {
  const response = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  if (!response.ok) {
    throw new Error(`Login falló para ${identifier}: ${response.status} ${await response.text()}`);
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

async function seedKnownStock(inventoryToken) {
  const current = await getBalance(inventoryToken);
  const delta = TARGET_PHYSICAL - current.physical;
  if (delta !== 0) {
    const adjust = await fetch(`${BASE_URL}/inventory/movements`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${inventoryToken}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `reservation-concurrency-fix-${SKU}-${LOCATION_ID}-${Date.now()}`,
      },
      body: JSON.stringify({
        skuId: SKU,
        locationId: LOCATION_ID,
        type: 'ADJUSTMENT',
        quantity: delta,
        reason: `Fijar físico conocido en ${TARGET_PHYSICAL} antes de la prueba de concurrencia de reservas`,
      }),
    });
    if (!adjust.ok) {
      throw new Error(`No se pudo fijar el físico inicial: ${adjust.status} ${await adjust.text()}`);
    }
  }

  // También liberamos cualquier "reserved" que haya quedado de una corrida
  // anterior interrumpida, ajustando reserved a 0 vía un ADJUSTMENT no es
  // posible (esa columna es de reservas, no de movimientos): en su lugar,
  // confiamos en que cada corrida usa una nueva Idempotency-Key y arranca de
  // un balance limpio (ver README del script).
}

async function fireReservation(clientToken, index) {
  const response = await fetch(`${BASE_URL}/reservations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${clientToken}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `reservation-concurrency-test-${SKU}-${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
    },
    body: JSON.stringify({
      items: [{ skuId: SKU, quantity: RESERVE_QUANTITY }],
    }),
  });
  const body = await response.json().catch(() => null);
  return { index, status: response.status, ok: response.ok, body };
}

async function main() {
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`SKU: ${SKU}  Ubicación: ${LOCATION_ID}`);

  const inventoryToken = await login('inventario@megastore.com', '123456');
  console.log('Login OK como inventario@megastore.com (rol INVENTORY).');
  const clientToken = await login('cliente@megastore.com', '123456');
  console.log('Login OK como cliente@megastore.com (rol CLIENT).');

  await seedKnownStock(inventoryToken);
  const before = await getBalance(inventoryToken);
  console.log('\n=== Saldo ANTES de la concurrencia ===');
  console.log(before);

  if (before.reserved !== 0) {
    console.log(
      `\n⚠️  "reserved" ya está en ${before.reserved} (reservas de una corrida previa). ` +
        'El resultado esperado de abajo asume reserved=0; ajusta TARGET_PHYSICAL o limpia manualmente si hace falta.',
    );
  }

  console.log(
    `\nDisparando ${CONCURRENT_REQUESTS} POST /reservations concurrentes de ${RESERVE_QUANTITY} unidad cada uno ` +
      `(demanda total ${CONCURRENT_REQUESTS * RESERVE_QUANTITY} contra disponible=${before.physical - before.reserved}).`,
  );

  const results = await Promise.all(
    Array.from({ length: CONCURRENT_REQUESTS }, (_, i) => fireReservation(clientToken, i + 1)),
  );

  const accepted = results.filter((r) => r.ok);
  const rejected = results.filter((r) => !r.ok);

  console.log('\n=== Resultado ===');
  console.log(`Aceptadas: ${accepted.length}`);
  console.log(`Rechazadas: ${rejected.length}`);
  const nonStockRejections = rejected.filter(
    (r) => !String(r.body?.detail ?? '').includes('INSUFFICIENT_STOCK'),
  );
  if (nonStockRejections.length > 0) {
    console.log('\n⚠️  Rechazos que NO son INSUFFICIENT_STOCK (revisar):');
    for (const r of nonStockRejections) {
      console.log(`  #${r.index}: status ${r.status} detail="${r.body?.detail ?? JSON.stringify(r.body)}"`);
    }
  }

  const after = await getBalance(inventoryToken);
  console.log('\n=== Saldo DESPUÉS de la concurrencia ===');
  console.log(after);

  const expectedAccepted = Math.min(
    CONCURRENT_REQUESTS,
    before.physical - before.reserved,
  );

  console.log('\n=== Verificación ===');
  console.log(`Aceptadas: ${accepted.length} (esperado: ${expectedAccepted})`);
  console.log(`Reservado final: ${after.reserved} (esperado: ${before.reserved + expectedAccepted})`);
  console.log(`Físico final: ${after.physical} (no debe cambiar): ${before.physical === after.physical}`);

  const allChecksPass =
    accepted.length === expectedAccepted &&
    after.reserved === before.reserved + expectedAccepted &&
    after.physical === before.physical &&
    after.reserved <= after.physical &&
    nonStockRejections.length === 0;

  console.log(
    allChecksPass
      ? '\n✅ RESULTADO: el locking de reservas evitó sobreventa; ninguna reserva quedó parcial.'
      : '\n❌ RESULTADO: algo no coincide con lo esperado, revisar arriba.',
  );

  process.exit(allChecksPass ? 0 : 1);
}

main().catch((error) => {
  console.error('Error ejecutando el script:', error);
  process.exit(1);
});
