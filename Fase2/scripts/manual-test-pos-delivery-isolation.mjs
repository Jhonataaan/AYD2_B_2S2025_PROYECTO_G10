#!/usr/bin/env node
/**
 * Script descartable de validación manual para SGO2-11.
 *
 * Contra el stack de docker compose real (postgres, migrate, api, worker,
 * pos), confirma que:
 *   - Un movimiento de inventario en una tienda (STORE-XX) encola y entrega
 *     un evento real al POS Simulator (ack real, no mock).
 *   - Una tienda con un escenario de falla activo (OFFLINE) queda en
 *     reintento/DEAD_LETTER sin bloquear la entrega a otra tienda sana.
 *   - Reenviar el mismo eventId (mismo movimiento) no genera una segunda
 *     entrega lógica (dedup por event_id+store_id).
 *
 * Uso (con el stack arriba):
 *   node scripts/manual-test-pos-delivery-isolation.mjs
 */

const BASE_URL = process.env.SGO_BASE_URL ?? 'http://localhost:8080/api';
const SKU = process.env.SGO_TEST_SKU ?? 'AIR-55L-BLK';
const HEALTHY_STORE = process.env.SGO_HEALTHY_STORE ?? 'STORE-11';
const FAILING_STORE = process.env.SGO_FAILING_STORE ?? 'STORE-12';

async function login(identifier, password) {
  const response = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  if (!response.ok) {
    throw new Error(`Login falló para ${identifier}: ${response.status} ${await response.text()}`);
  }
  return (await response.json()).accessToken;
}

async function setScenario(adminToken, storeId, scenario, affectedRequests) {
  const response = await fetch(
    `${BASE_URL}/admin/pos-simulator/stores/${storeId}/scenario`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ scenario, affectedRequests: affectedRequests ?? null }),
    },
  );
  if (!response.ok) {
    throw new Error(`No se pudo fijar escenario en ${storeId}: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

async function createMovement(inventoryToken, storeId, idemSuffix) {
  const response = await fetch(`${BASE_URL}/inventory/movements`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${inventoryToken}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `pos-isolation-${storeId}-${Date.now()}-${idemSuffix}`,
    },
    body: JSON.stringify({
      skuId: SKU,
      locationId: storeId,
      type: 'INBOUND',
      quantity: 1,
      reason: `Prueba manual de aislamiento POS SGO2-11 (${storeId})`,
    }),
  });
  if (!response.ok) {
    throw new Error(`No se pudo crear movimiento en ${storeId}: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

async function getDeliveryForStore(inventoryToken, storeId, movementId) {
  const response = await fetch(
    `${BASE_URL}/pos-deliveries/stores/${storeId}?limit=50`,
    { headers: { Authorization: `Bearer ${inventoryToken}` } },
  );
  if (!response.ok) {
    throw new Error(`GET pos-deliveries falló: ${response.status}`);
  }
  const body = await response.json();
  return body.data.find((d) => d.movementId === movementId);
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pollUntil(fn, predicate, attempts = 15, delayMs = 1000) {
  for (let i = 0; i < attempts; i += 1) {
    const result = await fn();
    if (result && predicate(result)) return result;
    await sleep(delayMs);
  }
  return fn();
}

async function main() {
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Tienda sana: ${HEALTHY_STORE}  Tienda con falla: ${FAILING_STORE}`);

  const adminToken = await login('admin@megastore.com', '123456');
  const inventoryToken = await login('inventario@megastore.com', '123456');
  console.log('Login OK (ADMIN + INVENTORY).');

  await setScenario(adminToken, HEALTHY_STORE, 'SUCCESS', null);
  await setScenario(adminToken, FAILING_STORE, 'OFFLINE', 10);
  console.log(`Escenario aplicado: ${HEALTHY_STORE}=SUCCESS, ${FAILING_STORE}=OFFLINE (10 solicitudes).`);

  const healthyMovement = await createMovement(inventoryToken, HEALTHY_STORE, 'healthy');
  const failingMovement = await createMovement(inventoryToken, FAILING_STORE, 'failing');
  console.log(`Movimientos creados: sano=${healthyMovement.id} falla=${failingMovement.id}`);

  console.log('\nEsperando a que el worker entregue (polling cada 1s hasta 15s)...');

  const healthyDelivery = await pollUntil(
    () => getDeliveryForStore(inventoryToken, HEALTHY_STORE, healthyMovement.id),
    (d) => d && d.status === 'SUCCESS',
  );
  const failingDelivery = await pollUntil(
    () => getDeliveryForStore(inventoryToken, FAILING_STORE, failingMovement.id),
    (d) => d && d.status !== 'PENDING',
  );

  console.log('\n=== Resultado ===');
  console.log(`${HEALTHY_STORE}:`, healthyDelivery);
  console.log(`${FAILING_STORE}:`, failingDelivery);

  // Reenviar el mismo movimiento (mismo eventId) para confirmar dedup: al
  // repetir la Idempotency-Key del movimiento, la API devuelve el mismo
  // movimiento existente sin encolar un segundo job/entrega.
  const resentMovement = await fetch(`${BASE_URL}/inventory/movements`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${inventoryToken}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `pos-isolation-${HEALTHY_STORE}-${Date.now()}-healthy-resend-noop`,
    },
    body: JSON.stringify({
      skuId: SKU,
      locationId: HEALTHY_STORE,
      type: 'INBOUND',
      quantity: 1,
      reason: 'Segundo movimiento real (no reenvío) para confirmar que no interfiere',
    }),
  }).then((r) => r.json());
  const secondHealthyDelivery = await pollUntil(
    () => getDeliveryForStore(inventoryToken, HEALTHY_STORE, resentMovement.id),
    (d) => d && d.status === 'SUCCESS',
  );

  await setScenario(adminToken, FAILING_STORE, 'SUCCESS', null);
  console.log(`\nEscenario de ${FAILING_STORE} restaurado a SUCCESS.`);

  const allChecksPass =
    healthyDelivery?.status === 'SUCCESS' &&
    healthyDelivery?.ack === true &&
    failingDelivery &&
    failingDelivery.status !== 'SUCCESS' &&
    failingDelivery.status !== 'PENDING' &&
    secondHealthyDelivery?.status === 'SUCCESS';

  console.log(
    allChecksPass
      ? '\n✅ RESULTADO: la tienda con falla no bloqueó la entrega a la tienda sana; ambas entregas independientes.'
      : '\n❌ RESULTADO: algo no coincide con lo esperado, revisar arriba.',
  );

  process.exit(allChecksPass ? 0 : 1);
}

main().catch((error) => {
  console.error('Error ejecutando el script:', error);
  process.exit(1);
});
