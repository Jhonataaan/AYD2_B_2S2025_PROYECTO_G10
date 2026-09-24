#!/usr/bin/env node
/**
 * SGO2-12 — Validación de concurrencia de inventario, reservas y POS
 * (dominio de Javier: SGO2-8, SGO2-9, SGO2-10, SGO2-11).
 *
 * Solo valida MI dominio. Los bugs de otros módulos van en
 * `report-cross-module-findings.mjs`, nunca aquí.
 *
 * Escenarios (stack real de docker compose, 2 réplicas de API detrás de nginx):
 *   1. 100 clientes compiten por 10 unidades
 *   2. Expiración y consumo simultáneos
 *   3. Reinicio del worker con reservas vencidas
 *   4. Eventos a 32 tiendas con una desconectada
 *   5. Reenvío del mismo eventId
 *   6. Consulta frontend/API después de cada escenario (API que consumen las
 *      pantallas /operations/inventory/* contra la verdad de Postgres)
 *   7. Despacho real: POST /shipments/:id/retry → job SHIPMENT_DISPATCH →
 *      worker → shipment-dispatch.handler → LogiExpress → fulfill(); physical
 *      y reserved bajan como resultado de ESE flujo (más reintento y fallo)
 *
 * Uso (desde Fase2/, con `docker compose up -d --build` arriba):
 *   node scripts/validate-sgo2-domain.mjs
 *
 * Códigos de salida:
 *   0  dominio sano: todas las invariantes se cumplen
 *   1  se rompió al menos una invariante del dominio (sobreventa, saldo
 *      negativo, duplicado lógico POS, estado inconsistente, API != BD)
 *   2  error de infraestructura (stack caído, login, fixture): no hay veredicto
 */
import { randomUUID } from 'node:crypto';
import {
  InfraError,
  Report,
  WEB_URL,
  api,
  assertStackUp,
  compose,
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
  USERS,
  createDispatchableOrder,
} from './lib/sgo2-harness.mjs';

const EXIT_OK = 0;
const EXIT_INVARIANT_BROKEN = 1;
const EXIT_INFRA = 2;

const STORES = Array.from({ length: 32 }, (_, i) => `STORE-${String(i + 1).padStart(2, '0')}`);
const FAILING_STORE = process.env.SGO_FAILING_STORE ?? 'STORE-17';

const report = new Report('sgo2-domain-validation', {
  suite: 'SGO2-12 suite principal (dominio inventario/reservas/POS)',
});
let tokens;
let viewScenario;

// ------------------------------------------------------------ escenario 6 (vistas)

/**
 * Lo que muestran /operations/inventory/:sku, /operations/inventory/reservations
 * y /operations/inventory/pos-deliveries sale de estos endpoints; se comparan
 * contra Postgres después de cada escenario.
 */
async function verifyViews(label, sku, { pos = false } = {}) {
  const truth = dbBalances(sku.id);
  const inv = await api('GET', `/inventory/${encodeURIComponent(sku.code)}`, { token: tokens.inventory });
  viewScenario.check(`[${label}] GET /inventory/:sku responde 200`, inv.ok, { expected: 200, actual: inv.status });
  if (inv.ok) {
    const shown = Object.fromEntries(
      inv.body.balances
        .filter((b) => truth[b.location.id] || b.physical !== 0 || b.reserved !== 0)
        .map((b) => [b.location.id, { physical: b.physical, reserved: b.reserved, available: b.available }]),
    );
    const expected = Object.fromEntries(
      Object.entries(truth).map(([loc, b]) => [loc, { ...b, available: b.physical - b.reserved }]),
    );
    viewScenario.check(`[${label}] disponibilidad por ubicación en pantalla == Postgres`,
      JSON.stringify(sortKeys(shown)) === JSON.stringify(sortKeys(expected)), { expected, actual: shown });
    const t = dbTotals(sku.id);
    viewScenario.check(`[${label}] totales en pantalla == Postgres`,
      inv.body.totals === undefined || (inv.body.totals.physical === t.physical && inv.body.totals.reserved === t.reserved),
      { expected: { physical: t.physical, reserved: t.reserved }, actual: inv.body.totals });
  }

  const dbStatus = Object.fromEntries(
    sql(`SELECT r.status, COUNT(DISTINCT r.id) AS n FROM inventory.reservations r
         JOIN inventory.reservation_items ri ON ri.reservation_id = r.id
         WHERE ri.sku_id = ${lit(sku.id)} GROUP BY r.status;`).map((r) => [r.status, Number(r.n)]),
  );
  const shownStatus = {};
  for (let page = 1; page <= 5; page += 1) {
    const res = await api('GET', `/reservations?sku=${encodeURIComponent(sku.code)}&limit=100&page=${page}`, { token: tokens.inventory });
    if (!res.ok) {
      viewScenario.check(`[${label}] GET /reservations?sku responde 200`, false, { expected: 200, actual: res.status });
      break;
    }
    for (const r of res.body.data) shownStatus[r.status] = (shownStatus[r.status] ?? 0) + 1;
    if (page >= res.body.meta.totalPages) break;
  }
  viewScenario.check(`[${label}] estados de reservas en pantalla == Postgres`,
    JSON.stringify(sortKeys(shownStatus)) === JSON.stringify(sortKeys(dbStatus)), { expected: dbStatus, actual: shownStatus });

  if (pos) {
    const dbPos = Object.fromEntries(
      sql(`SELECT pd.store_id, oj.status FROM inventory.pos_deliveries pd
           JOIN integration.outbox_jobs oj ON oj.id = pd.outbox_job_id
           WHERE pd.sku_id = ${lit(sku.id)};`).map((r) => [r.store_id, r.status]),
    );
    const shown = {};
    for (let page = 1; page <= 5; page += 1) {
      const res = await api('GET', `/pos-deliveries?sku=${encodeURIComponent(sku.code)}&limit=100&page=${page}`, { token: tokens.inventory });
      if (!res.ok) {
        viewScenario.check(`[${label}] GET /pos-deliveries?sku responde 200`, false, { expected: 200, actual: res.status });
        break;
      }
      for (const d of res.body.data) shown[d.storeId] = d.status;
      if (page >= res.body.meta.totalPages) break;
    }
    viewScenario.check(`[${label}] estado de entregas POS en pantalla == Postgres/Outbox`,
      JSON.stringify(sortKeys(shown)) === JSON.stringify(sortKeys(dbPos)), { expected: dbPos, actual: shown });
  }
}

function sortKeys(obj) {
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
}

async function verifyPages() {
  for (const route of [
    '/operations/inventory',
    '/operations/inventory/reservations',
    '/operations/inventory/pos-deliveries',
  ]) {
    const res = await fetch(`${WEB_URL}${route}`);
    viewScenario.check(`pantalla ${route} se sirve (HTTP 200)`, res.status === 200, { expected: 200, actual: res.status });
  }
}

// ------------------------------------------------------------ escenario 1

async function scenario1() {
  const sc = report.scenario('E1', '100 clientes compiten por 10 unidades');
  const sku = createTestSku('E1');
  const LOCATION = 'STORE-05';
  await inbound(tokens.inventory, sku, LOCATION, 10, 'e1');
  sc.note(`SKU aislado ${sku.code}: 10 unidades solo en ${LOCATION}; 100 POST /reservations concurrentes de 1 unidad.`);

  const results = await Promise.all(
    Array.from({ length: 100 }, (_, i) => reserve(tokens.client, sku, 1, `e1-${i}`)),
  );
  const accepted = results.filter((r) => r.status === 201);
  const rejected = results.filter((r) => r.status !== 201);
  const nonStock = rejected.filter((r) => !(r.status === 409 && String(r.body?.detail ?? '').includes('INSUFFICIENT_STOCK')));
  const t = dbTotals(sku.id);
  const [items] = sql(`SELECT COALESCE(SUM(ri.quantity),0) AS q, COUNT(DISTINCT r.id) AS n
                       FROM inventory.reservation_items ri JOIN inventory.reservations r ON r.id = ri.reservation_id
                       WHERE ri.sku_id = ${lit(sku.id)} AND r.status = 'ACTIVE';`);

  sc.check('exactamente 10 reservas aceptadas (una por unidad)', accepted.length === 10, { expected: 10, actual: accepted.length });
  sc.check('las 90 restantes se rechazan con 409 INSUFFICIENT_STOCK', rejected.length === 90 && nonStock.length === 0,
    { expected: '90 x 409 INSUFFICIENT_STOCK', actual: { rejected: rejected.length, otherErrors: nonStock.map((r) => r.status) } });
  sc.check('cero sobreventa: reserved == 10 == physical', t.reserved === 10 && t.physical === 10, { expected: { physical: 10, reserved: 10 }, actual: t });
  sc.check('ningún saldo negativo (available >= 0 en toda ubicación)', t.minAvailable >= 0 && t.minReserved >= 0, { expected: '>= 0', actual: t });
  sc.check('reservation_items ACTIVE suman exactamente 10 en 10 reservas distintas',
    Number(items.q) === 10 && Number(items.n) === 10, { expected: { q: 10, n: 10 }, actual: items });
  sc.check('todas las aceptadas quedaron en la única ubicación con stock',
    accepted.every((r) => r.body.items.every((it) => it.locationId === LOCATION)), { expected: LOCATION });

  await verifyViews('E1', sku);
}

// ------------------------------------------------------------ escenario 2

async function scenario2() {
  const sc = report.scenario('E2', 'Expiración y consumo simultáneos');
  const sku = createTestSku('E2');
  await inbound(tokens.inventory, sku, 'DC-01', 20, 'e2');

  const reservations = [];
  for (let i = 0; i < 12; i += 1) {
    const res = await reserve(tokens.client, sku, 1, `e2-${i}`);
    if (res.status !== 201) throw new InfraError(`No se pudo crear la reserva ${i} de E2: ${res.status}`);
    reservations.push(res.body.id);
  }
  const ids = reservations.map(lit).join(',');
  sql(`UPDATE inventory.reservations SET expires_at = now() + interval '2 seconds' WHERE id IN (${ids});`);
  sc.note('12 reservas de 1 unidad con expires_at = now()+2s; por cada una se disparan 2 consume + 1 release concurrentes, escalonados para cruzar el vencimiento.');

  await sleep(1400);
  const outcomes = await Promise.all(reservations.map(async (id, i) => {
    await sleep(i * 90); // 0 .. ~1s: la frontera de expiración cae en medio de la ráfaga
    const [c1, c2, rel] = await Promise.all([
      api('POST', `/reservations/${id}/consume`, { token: tokens.client }),
      api('POST', `/reservations/${id}/consume`, { token: tokens.client }),
      api('POST', `/reservations/${id}/release`, { token: tokens.client }),
    ]);
    return { id, consume: [c1.status, c2.status], release: rel.status };
  }));

  const final = Object.fromEntries(
    sql(`SELECT id, status FROM inventory.reservations WHERE id IN (${ids});`).map((r) => [r.id, r.status]),
  );
  const consumed = outcomes.filter((o) => final[o.id] === 'CONSUMED').length;
  const t = dbTotals(sku.id);

  const contradictions = outcomes.filter((o) => {
    const status = final[o.id];
    const anyConsumeOk = o.consume.includes(200);
    const releaseOk = o.release === 200;
    if (anyConsumeOk && releaseOk) return true; // dos ganadores para la misma reserva
    if (anyConsumeOk && status !== 'CONSUMED') return true;
    if (status === 'CONSUMED' && !anyConsumeOk) return true;
    return false;
  });
  const unexpected = outcomes.filter((o) => [...o.consume, o.release].some((s) => s !== 200 && s !== 409));

  sc.check('cada reserva terminó en un único estado terminal (ninguna ACTIVE)',
    Object.values(final).every((s) => ['CONSUMED', 'RELEASED', 'EXPIRED'].includes(s)), { expected: 'CONSUMED|RELEASED|EXPIRED', actual: final });
  sc.check('nunca hay dos ganadores: consume OK ⇔ estado final CONSUMED, y consume/release no ganan ambos',
    contradictions.length === 0, { expected: 0, actual: contradictions });
  sc.check('solo respuestas 200 o 409 (sin 5xx bajo la carrera)', unexpected.length === 0, { expected: '200|409', actual: unexpected });
  sc.check('reserved == unidades CONSUMED (lo liberado/expirado se devolvió exactamente una vez)',
    t.reserved === consumed, { expected: consumed, actual: t.reserved });
  sc.check('physical intacto (20) y sin saldos negativos', t.physical === 20 && t.minAvailable >= 0 && t.minReserved >= 0,
    { expected: { physical: 20 }, actual: t });
  const tally = Object.values(final).reduce((acc, s) => ({ ...acc, [s]: (acc[s] ?? 0) + 1 }), {});
  sc.note(`resultado de la carrera: ${JSON.stringify(tally)}`);

  await verifyViews('E2', sku);
}

// ------------------------------------------------------------ escenario 3

async function scenario3() {
  const sc = report.scenario('E3', 'Reinicio del worker con reservas vencidas');
  const sku = createTestSku('E3');
  await inbound(tokens.inventory, sku, 'DC-02', 5, 'e3');

  compose(['stop', 'worker'], { quiet: true });
  let workerStopped = true;
  try {
    const ids = [];
    for (let i = 0; i < 5; i += 1) {
      const res = await reserve(tokens.client, sku, 1, `e3-${i}`);
      if (res.status !== 201) throw new InfraError(`No se pudo crear la reserva ${i} de E3: ${res.status}`);
      ids.push(res.body.id);
    }
    const idList = ids.map(lit).join(',');
    sql(`UPDATE inventory.reservations SET expires_at = now() - interval '1 minute' WHERE id IN (${idList});`);
    sc.note('worker detenido; 5 reservas creadas y vencidas hace 1 minuto.');
    await sleep(3000);

    const whileDown = sql(`SELECT status, COUNT(*) AS n FROM inventory.reservations WHERE id IN (${idList}) GROUP BY status;`);
    sc.check('con el worker caído siguen ACTIVE y reserved == 5 (nadie las expiró a medias)',
      whileDown.length === 1 && whileDown[0].status === 'ACTIVE' && dbTotals(sku.id).reserved === 5,
      { expected: 'ACTIVE x5, reserved 5', actual: { whileDown, reserved: dbTotals(sku.id).reserved } });

    compose(['start', 'worker'], { quiet: true });
    workerStopped = false;
    sc.note('worker reiniciado; esperando su barrido (intervalo por defecto 15 s).');

    let statuses = [];
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      statuses = sql(`SELECT status, COUNT(*) AS n FROM inventory.reservations WHERE id IN (${idList}) GROUP BY status;`);
      if (statuses.length === 1 && statuses[0].status === 'EXPIRED') break;
      await sleep(2000);
    }
    const t = dbTotals(sku.id);
    sc.check('tras reiniciar, el worker expira las 5 reservas vencidas', statuses.length === 1 && statuses[0].status === 'EXPIRED',
      { expected: 'EXPIRED x5', actual: statuses });
    sc.check('el stock reservado se devolvió exactamente una vez (reserved 0, physical 5)', t.reserved === 0 && t.physical === 5,
      { expected: { physical: 5, reserved: 0 }, actual: t });

    // Idempotencia post-reinicio: un segundo reinicio + releases manuales no restan de nuevo.
    compose(['restart', 'worker'], { quiet: true });
    const releases = await Promise.all(ids.map((id) => api('POST', `/reservations/${id}/release`, { token: tokens.client })));
    await sleep(2000);
    const t2 = dbTotals(sku.id);
    sc.check('release repetido sobre reservas ya EXPIRED es no-op (200) y reserved no queda negativo',
      releases.every((r) => r.status === 200) && t2.reserved === 0 && t2.minReserved >= 0,
      { expected: { releases: '200 x5', reserved: 0 }, actual: { releases: releases.map((r) => r.status), reserved: t2.reserved } });
  } finally {
    if (workerStopped) compose(['start', 'worker'], { quiet: true });
  }

  await verifyViews('E3', sku);
}

// ------------------------------------------------------------ escenario 4

async function setScenario(storeId, scenario, affectedRequests = null) {
  const res = await api('PUT', `/admin/pos-simulator/stores/${storeId}/scenario`, {
    token: tokens.admin,
    body: { scenario, affectedRequests },
  });
  if (!res.ok) throw new InfraError(`No se pudo fijar ${scenario} en ${storeId}: ${res.status} ${JSON.stringify(res.body)}`);
}

async function scenario4() {
  const sc = report.scenario('E4', `Eventos a 32 tiendas con una desconectada (${FAILING_STORE} OFFLINE)`);
  const sku = createTestSku('E4');
  await Promise.all(STORES.filter((s) => s !== FAILING_STORE).map((s) => setScenario(s, 'SUCCESS')));
  await setScenario(FAILING_STORE, 'OFFLINE', null);

  try {
    const started = Date.now();
    const movements = await Promise.all(STORES.map(async (storeId) => {
      const t0 = Date.now();
      const res = await api('POST', '/inventory/movements', {
        token: tokens.inventory,
        idem: `sgo2-12-e4-${storeId}-${randomUUID()}`,
        body: { skuId: sku.code, locationId: storeId, type: 'INBOUND', quantity: 1, reason: 'SGO2-12 E4 fan-out 32 tiendas' },
      });
      return { storeId, status: res.status, ms: Date.now() - t0 };
    }));
    sc.note(`32 movimientos INBOUND concurrentes (uno por tienda) en ${Date.now() - started} ms.`);
    const failingMove = movements.find((m) => m.storeId === FAILING_STORE);
    sc.check('los 32 movimientos se registran (201), incluida la tienda caída: la venta no se bloquea',
      movements.every((m) => m.status === 201), { expected: '201 x32', actual: movements.filter((m) => m.status !== 201) });
    sc.check(`el movimiento en ${FAILING_STORE} no espera al POS caído (< 3 s)`, failingMove.ms < 3000,
      { expected: '< 3000 ms', actual: `${failingMove.ms} ms` });

    let rows = [];
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      rows = sql(`SELECT pd.store_id, oj.status, pd.ack FROM inventory.pos_deliveries pd
                  JOIN integration.outbox_jobs oj ON oj.id = pd.outbox_job_id WHERE pd.sku_id = ${lit(sku.id)};`);
      if (rows.filter((r) => r.store_id !== FAILING_STORE && r.status === 'SUCCESS').length === 31) break;
      await sleep(1500);
    }
    const healthy = rows.filter((r) => r.store_id !== FAILING_STORE);
    const failing = rows.filter((r) => r.store_id === FAILING_STORE);
    const perStore = rows.reduce((acc, r) => ({ ...acc, [r.store_id]: (acc[r.store_id] ?? 0) + 1 }), {});

    sc.check('exactamente una entrega lógica por tienda (32 registros, ninguno duplicado)',
      rows.length === 32 && Object.values(perStore).every((n) => n === 1), { expected: '32 x 1', actual: perStore });
    sc.check('las 31 tiendas sanas reciben el evento con ACK real del simulador',
      healthy.length === 31 && healthy.every((r) => r.status === 'SUCCESS' && r.ack === 't'),
      { expected: '31 x SUCCESS/ack', actual: healthy.filter((r) => r.status !== 'SUCCESS' || r.ack !== 't') });
    sc.check(`${FAILING_STORE} queda en reintento/DEAD_LETTER, nunca SUCCESS mientras está caída`,
      failing.length === 1 && failing[0].status !== 'SUCCESS', { expected: 'RETRY_SCHEDULED|PENDING|PROCESSING|DEAD_LETTER', actual: failing });

    await verifyViews('E4', sku, { pos: true });
  } finally {
    await setScenario(FAILING_STORE, 'SUCCESS');
    sc.note(`${FAILING_STORE} restaurada a SUCCESS al terminar.`);
  }
}

// ------------------------------------------------------------ escenario 5

async function scenario5() {
  const sc = report.scenario('E5', 'Reenvío del mismo eventId');
  const sku = createTestSku('E5');
  const STORE = 'STORE-09';
  await setScenario(STORE, 'SUCCESS');
  const idem = `sgo2-12-e5-${randomUUID()}`;
  const body = { skuId: sku.code, locationId: STORE, type: 'INBOUND', quantity: 1, reason: 'SGO2-12 E5 reenvío mismo evento' };

  const burst = await Promise.all(
    Array.from({ length: 10 }, () => api('POST', '/inventory/movements', { token: tokens.inventory, idem, body })),
  );
  const movementIds = new Set(burst.filter((r) => r.ok).map((r) => r.body.id));
  sc.note('10 POST /inventory/movements concurrentes con la misma Idempotency-Key (mismo evento de origen).');
  sc.check('las 10 solicitudes responden OK con el mismo movimiento', burst.every((r) => r.ok) && movementIds.size === 1,
    { expected: '1 movimiento', actual: { statuses: burst.map((r) => r.status), distinct: [...movementIds] } });
  const movementId = [...movementIds][0];

  let delivery;
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    [delivery] = sql(`SELECT oj.status FROM inventory.pos_deliveries pd JOIN integration.outbox_jobs oj ON oj.id = pd.outbox_job_id
                      WHERE pd.movement_id = ${lit(movementId)};`);
    if (delivery?.status === 'SUCCESS') break;
    await sleep(1000);
  }

  // Reenvío tardío (después del ACK) con la misma Idempotency-Key.
  const late = await api('POST', '/inventory/movements', { token: tokens.inventory, idem, body });
  await sleep(4000);

  const [counts] = sql(`SELECT
      (SELECT COUNT(*) FROM inventory.inventory_movements WHERE idempotency_key = ${lit(idem)}) AS movements,
      (SELECT COUNT(*) FROM inventory.pos_deliveries WHERE movement_id = ${lit(movementId)}) AS deliveries,
      (SELECT COUNT(*) FROM integration.outbox_jobs WHERE deduplication_key = ${lit(`pos-delivery:${movementId}`)}) AS jobs;`);
  const t = dbTotals(sku.id);

  const simEvents = [];
  for (let page = 1; page <= 20; page += 1) {
    const res = await api('GET', `/admin/pos-simulator/stores/${STORE}/events?page=${page}&limit=100`, { token: tokens.admin });
    if (!res.ok) break;
    simEvents.push(...res.body.data.filter((e) => e.eventId === movementId));
    if (page >= res.body.meta.totalPages) break;
  }

  sc.check('el reenvío tardío devuelve el mismo movimiento (no crea otro)', late.ok && late.body.id === movementId,
    { expected: movementId, actual: late.body?.id ?? late.status });
  sc.check('un solo movimiento, una sola entrega POS y un solo job Outbox para el evento',
    Number(counts.movements) === 1 && Number(counts.deliveries) === 1 && Number(counts.jobs) === 1, { expected: '1/1/1', actual: counts });
  sc.check('el stock sube exactamente 1 (no 10 ni 11)', t.physical === 1, { expected: 1, actual: t.physical });
  sc.check('la entrega llegó al simulador (SUCCESS)', delivery?.status === 'SUCCESS', { expected: 'SUCCESS', actual: delivery?.status });
  sc.check('el POS Simulator registra el eventId exactamente una vez (cero duplicados lógicos)', simEvents.length === 1,
    { expected: 1, actual: simEvents.length });

  await verifyViews('E5', sku, { pos: true });
}

// ------------------------------------------------------------ escenario 7 (despacho real)

/** Dispara el despacho real y espera a que el worker procese el job SHIPMENT_DISPATCH. */
async function dispatchAndWait(shipmentId) {
  const res = await api('POST', `/shipments/${shipmentId}/retry`, { token: tokens.logistics });
  if (!res.ok) throw new InfraError(`POST /shipments/${shipmentId}/retry falló: ${res.status} ${JSON.stringify(res.body)}`);
  const deadline = Date.now() + 60_000;
  let row;
  while (Date.now() < deadline) {
    [row] = sql(`SELECT status, metadata->'inventoryFulfillment' AS fulfillment FROM logistics.shipments WHERE id = ${lit(shipmentId)};`);
    const fulfillment = row?.fulfillment ? JSON.parse(row.fulfillment) : null;
    if (row?.status === 'PREPARING' && fulfillment) return { status: row.status, fulfillment };
    await sleep(1500);
  }
  return { status: row?.status, fulfillment: row?.fulfillment ? JSON.parse(row.fulfillment) : null };
}

async function scenario7(clientUserId) {
  const sc = report.scenario('E7', 'Despacho real vía shipment-dispatch.handler → fulfill() (OUTBOUND)');
  const sku = createTestSku('E7');
  await inbound(tokens.inventory, sku, 'DC-01', 10, 'e7');

  const sale = await reserve(tokens.client, sku, 3, 'e7');
  const consumed = await api('POST', `/reservations/${sale.body.id}/consume`, { token: tokens.client });
  if (sale.status !== 201 || consumed.status !== 200) throw new InfraError(`Venta E7 falló: ${sale.status}/${consumed.status}`);
  const before = dbTotals(sku.id);
  const order = createDispatchableOrder(sku, 3, sale.body.id, clientUserId);
  sc.note(`venta de 3 unidades (reserva CONSUMED) sobre 10 en DC-01 → ${JSON.stringify({ physical: before.physical, reserved: before.reserved })}; envío ${order.shipmentId} en GUIDE_PENDING.`);

  const first = await dispatchAndWait(order.shipmentId);
  const after = dbTotals(sku.id);
  const movements = sql(`SELECT quantity, actor_user_id, actor_system FROM inventory.inventory_movements
                         WHERE sku_id = ${lit(sku.id)} AND type = 'OUTBOUND';`);
  sc.note(`POST /shipments/:id/retry → job SHIPMENT_DISPATCH → worker → LogiExpress → envío ${first.status}; inventoryFulfillment=${JSON.stringify(first.fulfillment)}`);
  sc.check('el despacho real emite la guía y el envío pasa a PREPARING', first.status === 'PREPARING', { expected: 'PREPARING', actual: first.status });
  sc.check('el handler descontó la reserva de ESA orden (metadata FULFILLED)',
    first.fulfillment?.status === 'FULFILLED' && first.fulfillment?.reservationId === sale.body.id,
    { expected: { status: 'FULFILLED', reservationId: sale.body.id }, actual: first.fulfillment });
  sc.check('como resultado del despacho: physical 10→7 y reserved 3→0 (available 7)',
    after.physical === 7 && after.reserved === 0, { expected: { physical: 7, reserved: 0 }, actual: after });
  sc.check('un único OUTBOUND de -3 atribuido al actor de sistema worker:shipment-dispatch',
    movements.length === 1 && Number(movements[0].quantity) === -3 && movements[0].actor_system === 'worker:shipment-dispatch' && !movements[0].actor_user_id,
    { expected: '1 x -3 worker:shipment-dispatch', actual: movements });

  // Re-despacho de la misma orden (incidencia del transportista + POST /retry). Invariante MÍA:
  // pase lo que pase en logística, nunca se descuenta dos veces. (Hoy ese re-despacho muere en
  // DEAD_LETTER por el hallazgo L1 de logística, ver report-cross-module-findings.mjs.)
  sql(`UPDATE logistics.shipments SET status = 'INCIDENT' WHERE id = ${lit(order.shipmentId)};`);
  const redispatch = await api('POST', `/shipments/${order.shipmentId}/retry`, { token: tokens.logistics });
  const redispatchDeadline = Date.now() + 90_000;
  let redispatchJob;
  while (Date.now() < redispatchDeadline) {
    [redispatchJob] = sql(`SELECT status FROM integration.outbox_jobs WHERE aggregate_id = ${lit(order.shipmentId)}
                           AND job_type = 'SHIPMENT_DISPATCH' ORDER BY created_at DESC LIMIT 1;`);
    if (redispatchJob && ['SUCCESS', 'DEAD_LETTER'].includes(redispatchJob.status)) break;
    await sleep(2000);
  }
  const afterRetry = dbTotals(sku.id);
  const [movCount] = sql(`SELECT COUNT(*) AS n FROM inventory.inventory_movements WHERE sku_id = ${lit(sku.id)} AND type = 'OUTBOUND';`);
  sc.note(`re-despacho: POST /retry ${redispatch.status}, job ${redispatchJob?.status}`);
  sc.check('re-despachar la misma orden nunca descuenta dos veces (sigue 7/0 con un solo OUTBOUND)',
    afterRetry.physical === 7 && afterRetry.reserved === 0 && Number(movCount.n) === 1,
    { expected: { physical: 7, reserved: 0, outbound: 1 }, actual: { ...afterRetry, outbound: movCount.n } });

  // Semántica ante reintentos sobre el movimiento real que dejó el handler: fulfill() repetido = no-op.
  const replay = await api('POST', `/reservations/${sale.body.id}/fulfill`, { token: tokens.logistics });
  sc.check('fulfill() repetido sobre la reserva ya despachada por el handler: 200 alreadyFulfilled, mismo movimiento, sin descuento',
    replay.status === 200 && replay.body?.alreadyFulfilled === true
      && replay.body?.items?.[0]?.movementId === first.fulfillment?.movementIds?.[0] && dbTotals(sku.id).physical === 7,
    { expected: { status: 200, alreadyFulfilled: true, movementId: first.fulfillment?.movementIds?.[0] }, actual: { status: replay.status, body: replay.body } });

  // Fallo de fulfill(): reserva NO consumida. El despacho no se bloquea y el fallo queda auditado.
  const skuFail = createTestSku('E7FAIL');
  await inbound(tokens.inventory, skuFail, 'DC-01', 5, 'e7fail');
  const active = await reserve(tokens.client, skuFail, 2, 'e7fail');
  const orderFail = createDispatchableOrder(skuFail, 2, active.body.id, clientUserId);
  const failed = await dispatchAndWait(orderFail.shipmentId);
  const failTotals = dbTotals(skuFail.id);
  const [job] = sql(`SELECT status FROM integration.outbox_jobs WHERE aggregate_id = ${lit(orderFail.shipmentId)} AND job_type = 'SHIPMENT_DISPATCH'
                     ORDER BY created_at DESC LIMIT 1;`);
  sc.note(`reserva ACTIVE (no consumida) → envío ${failed.status}; inventoryFulfillment=${JSON.stringify(failed.fulfillment)}; job ${job?.status}`);
  sc.check('si fulfill() falla, el despacho NO se bloquea (guía emitida, PREPARING)', failed.status === 'PREPARING', { expected: 'PREPARING', actual: failed.status });
  sc.check('el fallo queda auditado en el envío (metadata FAILED con el motivo)',
    failed.fulfillment?.status === 'FAILED' && String(failed.fulfillment?.error).includes('RESERVATION_NOT_CONSUMED'),
    { expected: 'FAILED / RESERVATION_NOT_CONSUMED', actual: failed.fulfillment });
  sc.check('un fulfill() fallido no toca el stock (physical 5, reserved 2)', failTotals.physical === 5 && failTotals.reserved === 2,
    { expected: { physical: 5, reserved: 2 }, actual: failTotals });
  sc.check('el job de despacho termina (no queda reintentándose por el fallo de inventario)',
    job && !['PENDING', 'PROCESSING', 'RETRY_SCHEDULED'].includes(job.status), { expected: 'terminal', actual: job?.status });
  await api('POST', `/reservations/${active.body.id}/release`, { token: tokens.client });

  await verifyViews('E7', sku);
}

// ------------------------------------------------------------ main

async function main() {
  console.log('SGO2-12 · suite principal del dominio (inventario, reservas, POS)');
  await assertStackUp();
  tokens = await loginAll();

  // E6 acumula los checks de vistas que corre cada escenario al terminar
  // (se imprimen en línea como "[E<n>] ..."); se agrega al final del reporte.
  viewScenario = report.scenario('E6', 'Consulta frontend/API después de cada escenario', {}, { deferred: true });

  const clientUserId = userId(USERS.client);
  const scenarios = [scenario1, scenario2, scenario3, scenario4, scenario5, () => scenario7(clientUserId)];
  for (const run of scenarios) {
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
  console.log('\n━━ E6 · Consulta frontend/API después de cada escenario');
  report.scenarios.push(viewScenario.raw);
  await verifyPages();
  const viewChecks = viewScenario.raw.checks;
  console.log(`   ${viewChecks.filter((c) => c.pass).length}/${viewChecks.length} verificaciones de vistas (incluye las [E1]..[E5] de arriba)`);

  const failed = report.scenarios.flatMap((s) => s.checks.filter((c) => !c.pass).map((c) => `${s.id}: ${c.name}`));
  const exitCode = failed.length === 0 ? EXIT_OK : EXIT_INVARIANT_BROKEN;
  const total = report.scenarios.reduce((n, s) => n + s.checks.length, 0);
  const summary = {
    exitCode,
    exitMeaning: exitCode === EXIT_OK ? 'dominio sano' : 'invariante rota en el dominio',
    headline: exitCode === EXIT_OK
      ? `VERDE — ${total}/${total} verificaciones en 7 escenarios; cero sobreventa, cero saldos negativos, cero duplicados lógicos POS.`
      : `ROJO — ${failed.length} de ${total} verificaciones fallaron.`,
    failed,
  };
  const files = report.write(summary);
  console.log(`\n${summary.headline}`);
  console.log(`Evidencia: ${files.join(', ')}`);
  process.exit(exitCode);
}

main().catch((error) => {
  console.error(`\n⚠ ERROR DE INFRAESTRUCTURA (sin veredicto): ${error.message}`);
  try {
    report.write({ exitCode: EXIT_INFRA, exitMeaning: 'error de infraestructura', headline: `SIN VEREDICTO — ${error.message}`, failed: [] });
  } catch { /* sin disco: solo consola */ }
  process.exit(EXIT_INFRA);
});
