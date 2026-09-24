#!/usr/bin/env node
/**
 * SGO2-12 — Reporte de hallazgos cruzados (known issues de OTROS módulos que
 * afectan inventario). NO es la suite de mi dominio (esa es
 * `validate-sgo2-domain.mjs`, que debe estar en verde). Este reporte PUEDE y
 * DEBE salir en rojo hoy: es evidencia para el equipo.
 *
 * Qué reproduce, contra el stack real (ver docs/fase2/reconocimiento-javier.md §9):
 *   GAP   Vacío de OUTBOUND al despachar. DELIVERY ya invoca fulfill() desde
 *         shipment-dispatch.handler.ts (E2E en la suite principal, E7);
 *         PICKUP sigue pasando a PREPARING sin OUTBOUND.
 *   7a    D1  devolución multi-ítem solo reingresa el primer ítem.
 *   7b    D3  carrera en processIncident / createIncident (doble reingreso,
 *              doble devolución del mismo ítem).
 *   7c    D2  doble reingreso al reintentar: por D6 el process de 3 ítems
 *              falla con 500 después de reingresar; cada reintento vuelve a sumar.
 *   7d    D4  devolución sobre orden nunca despachada + invariante global de
 *              `reserved` (unidades de una orden devuelta siguen retenidas).
 *   L1    re-despacho de un envío con guía → DEAD_LETTER (logística).
 *   D5/D6/D7/L1 encontrados al construir este reporte (ver FINDINGS).
 *
 * Los fixtures de órdenes se insertan directo en Postgres (orders.*): el
 * objetivo es aislar el comportamiento de incidencias, no probar checkout.
 * No se modifica código de otros módulos.
 *
 * Uso (desde Fase2/, con el stack arriba):
 *   node scripts/report-cross-module-findings.mjs
 *
 * Códigos de salida:
 *   0   nada reproducido: todos los hallazgos cruzados ya están corregidos
 *   10  se reprodujeron hallazgos conocidos de otros módulos y/o el vacío de
 *       despacho (ESPERADO HOY); mi capacidad fulfill() funciona
 *   1   falló una verificación de MI dominio dentro del reporte (fulfill()
 *       roto o saldo inconsistente): regresión mía, no un known issue
 *   2   error de infraestructura: sin veredicto
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  FASE2_DIR,
  InfraError,
  Report,
  USERS,
  api,
  assertStackUp,
  createTestSku,
  dbBalances,
  dbTotals,
  inbound,
  lit,
  loginAll,
  reserve,
  sleep,
  sql,
  userId,
  createDispatchableOrder,
} from './lib/sgo2-harness.mjs';

const EXIT_NOTHING_REPRODUCED = 0;
const EXIT_KNOWN_ISSUES = 10;
const EXIT_MY_DOMAIN_BROKEN = 1;
const EXIT_INFRA = 2;

const FINDINGS = {
  GAP: 'GAP-OUTBOUND — despachos que no generan OUTBOUND (DELIVERY conectado en SGO2-12; PICKUP pendiente)',
  D1: 'D1 — incidents.service.ts processIncident: mismo Idempotency-Key para todos los ítems → solo se reingresa el primero',
  D2: 'D2 — incidents.service.ts processIncident: el reingreso ocurre antes de persistir el estado; si algo falla después, el reintento vuelve a sumar',
  D3: 'D3 — incidents.service.ts processIncident/createIncident: check-then-act sin lock → doble reingreso / devolución excedida',
  D4: 'D4 — incidents.service.ts: RETURN aceptado sobre órdenes no despachadas y reingreso a DC-01 por defecto',
  D5: 'D5 — incident.contracts.ts ProcessIncidentDto: locationId exige @IsUUID() pero las ubicaciones son códigos (DC-01, STORE-20) → no se puede elegir dónde reingresa',
  D6: 'D6 — support.incidents.inventory_movement_id es VARCHAR(100): con 3+ ítems los ids unidos no caben → 500 DESPUÉS de reingresar',
  D7: 'D7 — incidents generateNextIncidentNumber no es seguro en concurrencia → 500 duplicate key incidents_incident_number_key',
  L1: 'L1 — shipment-dispatch.handler.ts: re-ejecutar el despacho de un envío que ya tiene guía choca con uq_tracking_events_event_id, se clasifica como PROVIDER_TIMEOUT y termina en DEAD_LETTER',
};

const report = new Report('sgo2-cross-module-findings', {
  suite: 'SGO2-12 reporte de hallazgos cruzados (known issues)',
  findings: FINDINGS,
});
let tokens;
let clientUserId;

// ------------------------------------------------------------ fixtures de órdenes/incidencias

function createOrderFixture({ status, items, reservationId = null }) {
  const orderId = randomUUID();
  const orderNumber = `SGO212-${orderId.slice(0, 8).toUpperCase()}`;
  const total = items.reduce((sum, it) => sum + it.quantity * 100, 0);
  const itemRows = items.map((it) => ({ ...it, orderItemId: randomUUID() }));
  sql(`
    INSERT INTO orders.orders (id, order_number, customer_id, channel, reservation_id, total_amount, status)
      VALUES (${lit(orderId)}, ${lit(orderNumber)}, ${lit(clientUserId)}, 'WEB', ${reservationId ? lit(reservationId) : 'NULL'}, ${total}, ${lit(status)});
    ${itemRows.map((it) => `
    INSERT INTO orders.order_items (id, order_id, sku_id, sku, product_name, quantity, unit_price_amount, subtotal_amount)
      VALUES (${lit(it.orderItemId)}, ${lit(orderId)}, ${lit(it.sku.id)}, ${lit(it.sku.code)}, ${lit(`Producto ${it.sku.code}`)},
              ${it.quantity}, 100.00, ${it.quantity * 100}.00);`).join('')}
  `);
  return { orderId, items: itemRows };
}

async function createReturn(order, items) {
  return api('POST', `/orders/${order.orderId}/incidents`, {
    token: tokens.client,
    idem: `sgo2-12-incident-${randomUUID()}`,
    body: {
      type: 'RETURN',
      reason: 'SGO2-12 hallazgos cruzados: devolución de prueba',
      items: items.map((it) => ({ orderItemId: it.orderItemId, quantity: it.quantity })),
    },
  });
}

async function approve(incidentId) {
  const res = await api('POST', `/incidents/${incidentId}/approve`, {
    token: tokens.admin,
    idem: `sgo2-12-approve-${randomUUID()}`,
    body: { notes: 'SGO2-12 aprobación de prueba' },
  });
  if (!res.ok) throw new InfraError(`No se pudo aprobar la incidencia ${incidentId}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

// Sin locationId: por D5 ningún código de ubicación real pasa la validación, solo sirve el default (DC-01).
async function processIncident(incidentId, body = {}) {
  return api('POST', `/incidents/${incidentId}/process`, {
    token: tokens.admin,
    idem: `sgo2-12-process-${randomUUID()}`,
    body: { notes: 'SGO2-12 procesamiento de prueba', ...body },
  });
}

function physicalAt(sku, locationId) {
  return dbBalances(sku.id)[locationId]?.physical ?? 0;
}

// ------------------------------------------------------------ GAP: vacío de despacho

const WIRED = /INVENTORY_FULFILLMENT_PORT|InventoryFulfillmentPort|\.fulfill\(|\/fulfill\b/;

function staticWiring(files) {
  return files.map((rel) => {
    const src = readFileSync(path.join(FASE2_DIR, rel), 'utf8');
    return { file: rel, wired: WIRED.test(src) };
  });
}

async function scenarioGap() {
  const sc = report.scenario('GAP', 'Vacío de OUTBOUND al despachar + capacidad fulfill()', {
    owner: 'Logística (conectar) / Javier (capacidad fulfill)',
    ref: FINDINGS.GAP,
  });

  // 1. Comportamiento actual de cada venta (lo mismo que hace checkout: reserve + consume).
  const sku = createTestSku('GAP');
  await inbound(tokens.inventory, sku, 'DC-01', 10, 'gap');
  const sales = [];
  for (let i = 0; i < 3; i += 1) {
    const r = await reserve(tokens.client, sku, 1, `gap-${i}`);
    const c = await api('POST', `/reservations/${r.body.id}/consume`, { token: tokens.client });
    if (r.status !== 201 || c.status !== 200) throw new InfraError(`No se pudo simular la venta ${i}: ${r.status}/${c.status}`);
    sales.push(r.body.id);
  }
  const afterSales = dbTotals(sku.id);
  sc.note(`3 ventas de 1 unidad (reserve + consume, igual que checkout) sobre 10 unidades en DC-01: ${JSON.stringify({ physical: afterSales.physical, reserved: afterSales.reserved })}.`);
  sc.check('al pagar (antes de despachar) cada venta sube reserved y physical no baja — correcto por diseño',
    afterSales.reserved === 3 && afterSales.physical === 10, { kind: 'info', expected: { physical: 10, reserved: 3 }, actual: afterSales });

  // DELIVERY: el OUTBOUND lo genera el worker de despacho (validado de punta a punta en la suite principal, E7).
  const [dispatchWiring] = staticWiring(['backend/apps/worker/src/logistics/shipment-dispatch.handler.ts']);
  const deliveryWired = dispatchWiring.wired;
  sc.check('despacho DELIVERY: shipment-dispatch.handler.ts invoca fulfill() al emitir la guía',
    deliveryWired, { kind: 'known-issue', ref: 'GAP', expected: 'referencia a InventoryFulfillmentPort', actual: dispatchWiring });
  // PICKUP no pasa por ese handler: pasa a PREPARING directo en estos dos puntos.
  const pickup = staticWiring([
    'backend/apps/api/src/logistics/application/shipments.service.ts',
    'backend/apps/worker/src/billing/invoice-generation.handler.ts',
  ]);
  sc.check('recogida en tienda (PICKUP): los flujos que la pasan a PREPARING invocan fulfill()',
    pickup.every((w) => w.wired), {
      kind: 'known-issue', ref: 'GAP',
      expected: 'shipments.service.ts e invoice-generation.handler.ts referencian InventoryFulfillmentPort',
      actual: pickup,
    });
  const workaroundKind = deliveryWired ? 'info' : 'known-issue';
  if (deliveryWired) {
    sc.note('Con el despacho conectado, los dos chequeos siguientes quedan como informativos: describen qué pasa si alguien registra a mano el OUTBOUND de un envío (hoy duplicaría el descuento que ya hace fulfill()).');
  }

  // 2. Efecto acumulativo: el conteo físico real no se puede reconciliar sin romper "available".
  const skuAll = createTestSku('GAPALL');
  await inbound(tokens.inventory, skuAll, 'DC-01', 4, 'gapall');
  for (let i = 0; i < 4; i += 1) {
    const r = await reserve(tokens.client, skuAll, 1, `gapall-${i}`);
    await api('POST', `/reservations/${r.body.id}/consume`, { token: tokens.client });
  }
  const recount = await api('POST', '/inventory/movements', {
    token: tokens.inventory,
    idem: `sgo2-12-gap-recount-${randomUUID()}`,
    body: { skuId: skuAll.code, locationId: 'DC-01', type: 'ADJUSTMENT', quantity: -4, reason: 'SGO2-12: conteo físico real tras despachar 4 ventas' },
  });
  sc.check('conteo físico real tras despachar TODO lo vendido se puede registrar (physical 4 → 0)',
    recount.ok, {
      kind: workaroundKind, ref: 'GAP', expected: '201',
      actual: `${recount.status} ${String(recount.body?.detail ?? '').slice(0, 90)} (physical < reserved queda prohibido: reserved nunca bajó)`,
    });

  const skuManual = createTestSku('GAPMANUAL');
  await inbound(tokens.inventory, skuManual, 'DC-01', 10, 'gapmanual');
  for (let i = 0; i < 3; i += 1) {
    const r = await reserve(tokens.client, skuManual, 1, `gapmanual-${i}`);
    await api('POST', `/reservations/${r.body.id}/consume`, { token: tokens.client });
  }
  const manualOut = await api('POST', '/inventory/movements', {
    token: tokens.inventory,
    idem: `sgo2-12-gap-manual-${randomUUID()}`,
    body: { skuId: skuManual.code, locationId: 'DC-01', type: 'OUTBOUND', quantity: 3, reason: 'SGO2-12: registrar a mano la salida de 3 unidades despachadas' },
  });
  const manual = dbTotals(skuManual.id);
  sc.check('registrar a mano el OUTBOUND del despacho deja available correcto (10 - 3 vendidas = 7)',
    manualOut.ok && manual.physical - manual.reserved === 7, {
      kind: workaroundKind, ref: 'GAP', expected: { available: 7 },
      actual: { status: manualOut.status, physical: manual.physical, reserved: manual.reserved, available: manual.physical - manual.reserved },
    });
  sc.note('Con el workaround manual cada venta se descuenta DOS veces de available (physical -N y reserved sigue +N): con volumen, available tiende a cero y se rechazan reservas con stock real.');

  // 3. La capacidad nueva (MI dominio): si falla aquí es regresión mía → exit 1.
  const fulfillments = await Promise.all(sales.map((id) => api('POST', `/reservations/${id}/fulfill`, { token: tokens.logistics })));
  const afterFulfill = dbTotals(sku.id);
  sc.check('[mi dominio] fulfill() despacha las 3 ventas: physical 10→7, reserved 3→0, available 7',
    fulfillments.every((f) => f.status === 200) && afterFulfill.physical === 7 && afterFulfill.reserved === 0,
    { kind: 'invariant', expected: { physical: 7, reserved: 0 }, actual: { statuses: fulfillments.map((f) => f.status), ...afterFulfill } });

  const replay = await Promise.all(sales.map((id) => api('POST', `/reservations/${id}/fulfill`, { token: tokens.logistics })));
  const afterReplay = dbTotals(sku.id);
  sc.check('[mi dominio] fulfill() repetido es idempotente (alreadyFulfilled, sin doble descuento)',
    replay.every((f) => f.status === 200 && f.body.alreadyFulfilled === true) && afterReplay.physical === 7 && afterReplay.reserved === 0,
    { kind: 'invariant', expected: { physical: 7, reserved: 0 }, actual: afterReplay });

  const [movs] = sql(`SELECT COUNT(*) AS n, COALESCE(SUM(quantity),0) AS q FROM inventory.inventory_movements
                      WHERE sku_id = ${lit(sku.id)} AND type = 'OUTBOUND';`);
  sc.check('[mi dominio] cada despacho deja un movimiento OUTBOUND auditable (3 movimientos, -3 en total)',
    Number(movs.n) === 3 && Number(movs.q) === -3, { kind: 'invariant', expected: { n: 3, q: -3 }, actual: movs });

  const active = await reserve(tokens.client, sku, 1, 'gap-active');
  const notConsumed = await api('POST', `/reservations/${active.body.id}/fulfill`, { token: tokens.logistics });
  sc.check('[mi dominio] fulfill() rechaza una reserva ACTIVE (RESERVATION_NOT_CONSUMED) sin tocar stock',
    notConsumed.status === 409 && String(notConsumed.body?.detail).includes('RESERVATION_NOT_CONSUMED') && dbTotals(sku.id).physical === 7,
    { kind: 'invariant', expected: 409, actual: notConsumed.status });
  await api('POST', `/reservations/${active.body.id}/release`, { token: tokens.client });

  // Despacho desde una tienda: el OUTBOUND también llega al POS de esa tienda, una sola vez.
  const skuStore = createTestSku('GAPSTORE');
  await inbound(tokens.inventory, skuStore, 'STORE-21', 2, 'gapstore');
  const rs = await reserve(tokens.client, skuStore, 1, 'gapstore');
  await api('POST', `/reservations/${rs.body.id}/consume`, { token: tokens.client });
  const fs = await api('POST', `/reservations/${rs.body.id}/fulfill`, { token: tokens.logistics });
  await api('POST', `/reservations/${rs.body.id}/fulfill`, { token: tokens.logistics });
  const movementId = fs.body?.items?.[0]?.movementId;
  let delivery = [];
  const deadline = Date.now() + 30_000;
  while (movementId && Date.now() < deadline) {
    delivery = sql(`SELECT oj.status FROM inventory.pos_deliveries pd JOIN integration.outbox_jobs oj ON oj.id = pd.outbox_job_id
                    WHERE pd.movement_id = ${lit(movementId)};`);
    if (delivery[0]?.status === 'SUCCESS') break;
    await sleep(1000);
  }
  sc.check('[mi dominio] despacho desde STORE-21 publica un único evento OUTBOUND al POS y llega (SUCCESS)',
    fs.status === 200 && delivery.length === 1 && delivery[0].status === 'SUCCESS',
    { kind: 'invariant', expected: '1 entrega SUCCESS', actual: { status: fs.status, delivery } });
}

// ------------------------------------------------------------ 7a: D1

async function scenario7a() {
  const sc = report.scenario('7a', 'Devolución de 3 SKUs distintos: los 3 deben reingresar', { owner: 'Incidencias/devoluciones', ref: FINDINGS.D1 });
  const skus = ['7A1', '7A2', '7A3'].map((l) => createTestSku(l));
  for (const s of skus) await inbound(tokens.inventory, s, 'DC-01', 5, '7a');
  const order = createOrderFixture({ status: 'DELIVERED', items: skus.map((sku) => ({ sku, quantity: 1 })) });

  const created = await createReturn(order, order.items);
  if (created.status !== 201) throw new InfraError(`No se pudo crear la devolución 7a: ${created.status} ${JSON.stringify(created.body)}`);
  await approve(created.body.id);
  const processed = await processIncident(created.body.id);
  const [stored] = sql(`SELECT status, inventory_movement_id FROM support.incidents WHERE id = ${lit(created.body.id)};`);
  sc.note(`incidencia ${created.body.incidentNumber}: HTTP ${processed.status}; en BD queda status=${stored.status}, inventory_movement_id=${stored.inventory_movement_id || 'NULL'}`);

  const after = skus.map((s) => ({ sku: s.code, physical: physicalAt(s, 'DC-01') }));
  skus.forEach((s, i) => {
    sc.check(`${s.code} reingresa +1 en DC-01 (5 → 6)`, after[i].physical === 6,
      { kind: 'known-issue', ref: 'D1', expected: 6, actual: after[i].physical });
  });
  sc.check('procesar una devolución de 3 ítems responde 2xx (no 500)', processed.ok,
    { kind: 'known-issue', ref: 'D6', expected: '2xx', actual: `${processed.status} ${processed.body?.title ?? ''} (value too long for type character varying(100) en updateStatus)` });
  const ids = String(processed.body?.inventoryMovementId ?? '').split(',').filter(Boolean);
  sc.check('inventoryMovementId registra 3 movimientos distintos', new Set(ids).size === 3,
    { kind: 'known-issue', ref: 'D1', expected: '3 ids distintos', actual: ids });
  sc.check('la incidencia no se marca PROCESSED si faltó reingresar ítems',
    !(processed.body?.status === 'PROCESSED' && after.some((a) => a.physical !== 6)),
    { kind: 'known-issue', ref: 'D1', expected: 'no PROCESSED con reingreso incompleto', actual: processed.body?.status });
}

// ------------------------------------------------------------ 7b: D3

async function scenario7b() {
  const sc = report.scenario('7b', 'Procesar la misma devolución en paralelo / devolver el mismo ítem en paralelo', { owner: 'Incidencias/devoluciones', ref: FINDINGS.D3 });
  const sku = createTestSku('7B');
  await inbound(tokens.inventory, sku, 'DC-01', 5, '7b');
  const order = createOrderFixture({ status: 'DELIVERED', items: [{ sku, quantity: 1 }] });
  const created = await createReturn(order, order.items);
  if (created.status !== 201) throw new InfraError(`No se pudo crear la devolución 7b: ${created.status}`);
  await approve(created.body.id);

  const parallel = await Promise.all(Array.from({ length: 5 }, () => processIncident(created.body.id)));
  const restocked = physicalAt(sku, 'DC-01') - 5;
  sc.note(`5 POST /incidents/:id/process concurrentes (Idempotency-Key distintas): ${JSON.stringify(parallel.map((p) => p.status))}`);
  sc.check('una devolución de 1 unidad reingresa exactamente 1 aunque se procese en paralelo', restocked === 1,
    { kind: 'known-issue', ref: 'D3', expected: 1, actual: restocked });
  sc.check('solo una de las llamadas concurrentes gana la transición a PROCESSED',
    parallel.filter((p) => p.status >= 200 && p.status < 300).length === 1,
    { kind: 'known-issue', ref: 'D3', expected: '1 éxito', actual: parallel.map((p) => p.status) });

  // Carrera en la creación: 5 devoluciones simultáneas del mismo ítem (cantidad comprada: 1).
  const sku2 = createTestSku('7B2');
  const order2 = createOrderFixture({ status: 'DELIVERED', items: [{ sku: sku2, quantity: 1 }] });
  const creations = await Promise.all(Array.from({ length: 5 }, () => createReturn(order2, order2.items)));
  const accepted = creations.filter((c) => c.status === 201).length;
  sc.check('crear devoluciones concurrentes nunca responde 500', creations.every((c) => c.status < 500),
    { kind: 'known-issue', ref: 'D7', expected: '201 o 4xx', actual: `${JSON.stringify(creations.map((c) => c.status))} (duplicate key incidents_incident_number_key)` });
  sc.check('no se aceptan más unidades devueltas que las compradas (máx. 1 devolución de 1 unidad)', accepted <= 1,
    { kind: 'known-issue', ref: 'D3', expected: '<= 1', actual: `${accepted} devoluciones aceptadas: ${JSON.stringify(creations.map((c) => c.status))}` });
}

// ------------------------------------------------------------ 7c: D2 (latente)

async function scenario7c() {
  const sc = report.scenario('7c', 'Fallo después de reingresar + reintento no debe reingresar dos veces', { owner: 'Incidencias/devoluciones', ref: FINDINGS.D2 });
  const skus = ['7C1', '7C2', '7C3'].map((l) => createTestSku(l));
  for (const s of skus) await inbound(tokens.inventory, s, 'DC-01', 5, '7c');
  const order = createOrderFixture({ status: 'DELIVERED', items: skus.map((sku) => ({ sku, quantity: 1 })) });
  const created = await createReturn(order, order.items);
  if (created.status !== 201) throw new InfraError(`No se pudo crear la devolución 7c: ${created.status}`);
  await approve(created.body.id);

  const attempts = [];
  for (let i = 0; i < 3; i += 1) {
    const res = await processIncident(created.body.id);
    attempts.push({ status: res.status, physicalFirstSku: physicalAt(skus[0], 'DC-01') });
  }
  const [stored] = sql(`SELECT status FROM support.incidents WHERE id = ${lit(created.body.id)};`);
  sc.note(`3 intentos de process sobre la misma devolución (el operador reintenta tras el 500): ${JSON.stringify(attempts)}; estado en BD: ${stored.status}`);
  const restocked = Object.fromEntries(skus.map((s) => [s.code.split('-')[1], physicalAt(s, 'DC-01') - 5]));
  sc.check('reintentar no vuelve a reingresar: cada SKU devuelto suma exactamente +1', Object.values(restocked).every((n) => n === 1),
    { kind: 'known-issue', ref: 'D2', expected: { '7C1': 1, '7C2': 1, '7C3': 1 }, actual: restocked });
  sc.note('Mecánica: incidents.service.ts:490-531 aplica createMovement ítem por ítem ANTES de la transacción que persiste status/inventory_movement_id; cualquier fallo posterior (aquí D6) deja el reingreso aplicado y sin registrar, y el reintento con otra Idempotency-Key lo repite.');
}

// ------------------------------------------------------------ 7d: D4 + invariante global

async function scenario7d() {
  const sc = report.scenario('7d', 'Invariante global después de vender y devolver una orden NO despachada', { owner: 'Incidencias/devoluciones', ref: FINDINGS.D4 });
  const sku = createTestSku('7D');
  await inbound(tokens.inventory, sku, 'STORE-20', 5, '7d');
  const r = await reserve(tokens.client, sku, 2, '7d');
  await api('POST', `/reservations/${r.body.id}/consume`, { token: tokens.client });
  const before = dbTotals(sku.id);
  sc.note(`venta de 2 unidades en STORE-20 (reserva ${r.body.id} CONSUMED); orden en estado PAID, nunca despachada. Saldo: ${JSON.stringify({ physical: before.physical, reserved: before.reserved })}`);

  const order = createOrderFixture({ status: 'PAID', items: [{ sku, quantity: 2 }], reservationId: r.body.id });
  const created = await createReturn(order, order.items);
  sc.check('una orden que nunca salió (PAID) no admite RETURN (debería ser cancelación)', created.status !== 201,
    { kind: 'known-issue', ref: 'D4', expected: 'rechazo 4xx', actual: created.status });

  if (created.status === 201) {
    await approve(created.body.id);
    const withOrigin = await processIncident(created.body.id, { locationId: 'STORE-20' });
    sc.check('se puede indicar la ubicación de reingreso (locationId: "STORE-20")', withOrigin.ok,
      { kind: 'known-issue', ref: 'D5', expected: '2xx', actual: `${withOrigin.status} ${JSON.stringify(withOrigin.body?.errors ?? withOrigin.body?.detail)}` });
    const processed = await processIncident(created.body.id);
    const after = dbTotals(sku.id);
    const balances = dbBalances(sku.id);
    sc.note(`procesada sin locationId (estado ${processed.body?.status}); saldos: ${JSON.stringify(balances)}`);
    sc.check('physical total no cambia: la mercadería nunca salió, no hay nada que reingresar (5)', after.physical === 5,
      { kind: 'known-issue', ref: 'D4', expected: 5, actual: after.physical });
    sc.check('si hubiera reingreso, vuelve a la ubicación de origen (STORE-20), no a DC-01 por defecto', !balances['DC-01'],
      { kind: 'known-issue', ref: 'D4', expected: 'sin saldo en DC-01', actual: balances['DC-01'] ?? null });
    sc.check('reserved == unidades comprometidas de órdenes vigentes (la orden devuelta no retiene stock: 0)', after.reserved === 0,
      { kind: 'known-issue', ref: 'D4', expected: 0, actual: after.reserved });
    sc.note('Misma familia que el hallazgo SGO2-9 de cancelación: ningún flujo posventa libera ni despacha la reserva CONSUMED; sus unidades quedan en reserved indefinidamente.');
  }
}

// ------------------------------------------------------------ L1: re-despacho de logística

async function scenarioL1() {
  const sc = report.scenario('L1', 'Re-despacho de un envío que ya tiene guía (reintento del job / POST /retry)', {
    owner: 'Logística', ref: FINDINGS.L1,
  });
  const sku = createTestSku('L1');
  await inbound(tokens.inventory, sku, 'DC-01', 5, 'l1');
  const sale = await reserve(tokens.client, sku, 1, 'l1');
  await api('POST', `/reservations/${sale.body.id}/consume`, { token: tokens.client });
  const order = createDispatchableOrder(sku, 1, sale.body.id, clientUserId);

  async function retryAndWait() {
    const res = await api('POST', `/shipments/${order.shipmentId}/retry`, { token: tokens.logistics });
    const deadline = Date.now() + 90_000;
    let job;
    while (Date.now() < deadline) {
      [job] = sql(`SELECT status, last_error_sanitized FROM integration.outbox_jobs WHERE aggregate_id = ${lit(order.shipmentId)}
                   AND job_type = 'SHIPMENT_DISPATCH' ORDER BY created_at DESC LIMIT 1;`);
      if (job && ['SUCCESS', 'DEAD_LETTER'].includes(job.status)) break;
      await sleep(2000);
    }
    const [shipment] = sql(`SELECT status, tracking_number, metadata->>'lastDispatchError' AS err FROM logistics.shipments WHERE id = ${lit(order.shipmentId)};`);
    return { http: res.status, job, shipment };
  }

  const first = await retryAndWait();
  sc.note(`primer despacho: ${JSON.stringify(first)}`);
  sql(`UPDATE logistics.shipments SET status = 'INCIDENT' WHERE id = ${lit(order.shipmentId)};`);
  const second = await retryAndWait();
  sc.note(`re-despacho (LogiExpress responde la misma guía, es idempotente): ${JSON.stringify(second)}`);
  sc.check('re-ejecutar el despacho de un envío con guía termina bien (no DEAD_LETTER)', second.job?.status === 'SUCCESS',
    { kind: 'known-issue', ref: 'L1', expected: 'SUCCESS', actual: `${second.job?.status} (${second.job?.last_error_sanitized}); lastDispatchError: ${second.shipment?.err}` });
  sc.check('el envío con guía emitida no vuelve a GUIDE_PENDING', second.shipment?.status !== 'GUIDE_PENDING',
    { kind: 'known-issue', ref: 'L1', expected: 'PREPARING', actual: `${second.shipment?.status} con tracking ${second.shipment?.tracking_number}` });
  const t = dbTotals(sku.id);
  sc.check('[mi dominio] aun así el inventario se descontó una sola vez (physical 4, reserved 0)', t.physical === 4 && t.reserved === 0,
    { kind: 'invariant', expected: { physical: 4, reserved: 0 }, actual: t });
  sc.note('Riesgo para inventario: si el worker cae entre el commit de la guía y fulfill(), el reintento del job muere aquí antes de llegar a fulfill() y esa orden queda sin OUTBOUND (reprocesable con POST /reservations/:id/fulfill; queda visible porque falta metadata.inventoryFulfillment).');
}

// ------------------------------------------------------------ main

async function main() {
  console.log('SGO2-12 · reporte de hallazgos cruzados (known issues de otros módulos) — PUEDE salir en rojo a propósito');
  await assertStackUp();
  tokens = await loginAll();
  clientUserId = userId(USERS.client);

  for (const run of [scenarioGap, scenarioL1, scenario7a, scenario7b, scenario7c, scenario7d]) {
    try {
      await run();
    } catch (error) {
      if (error instanceof InfraError) throw error;
      const current = report.scenarios[report.scenarios.length - 1];
      current.error = error.message;
      current.checks.push({ name: 'el escenario terminó sin excepción', pass: false, kind: 'invariant', actual: error.message });
      console.log(`   ✘ excepción: ${error.message}`);
    }
  }

  const all = report.scenarios.flatMap((s) => s.checks.map((c) => ({ ...c, scenario: s.id })));
  const myFailures = all.filter((c) => c.kind === 'invariant' && c.pass === false);
  const reproduced = all.filter((c) => c.kind === 'known-issue' && c.pass === false);
  const latent = all.filter((c) => c.kind === 'latent');
  const byRef = reproduced.reduce((acc, c) => ({ ...acc, [c.ref]: [...(acc[c.ref] ?? []), `${c.scenario}: ${c.name}`] }), {});

  let exitCode = EXIT_NOTHING_REPRODUCED;
  if (reproduced.length > 0) exitCode = EXIT_KNOWN_ISSUES;
  if (myFailures.length > 0) exitCode = EXIT_MY_DOMAIN_BROKEN;

  const meaning = {
    [EXIT_NOTHING_REPRODUCED]: 'ningún hallazgo cruzado reproducido',
    [EXIT_KNOWN_ISSUES]: 'hallazgos conocidos de otros módulos reproducidos (esperado hoy); mi dominio OK',
    [EXIT_MY_DOMAIN_BROKEN]: 'falló una verificación de MI dominio (fulfill) — regresión propia',
  }[exitCode];

  console.log('\n══ RESUMEN DE HALLAZGOS CRUZADOS ══');
  for (const [ref, label] of Object.entries(FINDINGS)) {
    const hits = byRef[ref] ?? [];
    const state = hits.length > 0 ? `REPRODUCIDO (${hits.length} verificaciones)` : latent.some((l) => l.ref === ref) ? 'LATENTE (no ejecutable hoy)' : 'no reproducido';
    console.log(`  ${hits.length > 0 ? '✘' : latent.some((l) => l.ref === ref) ? '◌' : '✔'} ${label}\n      → ${state}`);
  }
  const mine = all.filter((c) => c.kind === 'invariant');
  console.log(`  ${myFailures.length === 0 ? '✔' : '✘'} Capacidad fulfill() (mi dominio): ${mine.length - myFailures.length}/${mine.length} verificaciones OK`);

  const summary = {
    exitCode,
    exitMeaning: meaning,
    headline: exitCode === EXIT_KNOWN_ISSUES
      ? `ROJO ESPERADO — ${reproduced.length} verificaciones reproducen known issues (${Object.keys(byRef).join(', ')}); fulfill() de mi dominio OK (${mine.length}/${mine.length}).`
      : exitCode === EXIT_MY_DOMAIN_BROKEN
        ? `ROJO PROPIO — ${myFailures.length} verificaciones de mi dominio fallaron: ${myFailures.map((f) => f.name).join('; ')}`
        : 'VERDE — ningún hallazgo cruzado se reprodujo (todos corregidos).',
    reproducedByFinding: byRef,
    latent: latent.map((l) => `${l.scenario}: ${l.name} [${l.ref}]`),
    myDomainFailures: myFailures.map((f) => `${f.scenario}: ${f.name}`),
  };
  const files = report.write(summary);
  console.log(`\n${summary.headline}`);
  console.log(`código de salida ${exitCode}: ${meaning}`);
  console.log(`Evidencia: ${files.join(', ')}`);
  process.exit(exitCode);
}

main().catch((error) => {
  console.error(`\n⚠ ERROR DE INFRAESTRUCTURA (sin veredicto): ${error.message}`);
  try {
    report.write({ exitCode: EXIT_INFRA, exitMeaning: 'error de infraestructura', headline: `SIN VEREDICTO — ${error.message}` });
  } catch { /* sin disco: solo consola */ }
  process.exit(EXIT_INFRA);
});
