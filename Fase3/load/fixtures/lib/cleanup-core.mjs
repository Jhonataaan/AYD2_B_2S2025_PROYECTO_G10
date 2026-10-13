/**
 * Limpieza mínima de una corrida de carga, reutilizable por cleanup.mjs y por
 * el catch de prepare.mjs.
 *
 * Identificación EXACTA de los datos de la corrida, sin LIKE ni comodines:
 *   - SKU:       catalog.skus.attributes->>'loadRunId' = <runId>.
 *   - Productos: slug igual a load-<runId>-<rol>, con rol throughput, contention
 *                o warmup (SKU_ROLES de plan.mjs).
 *   - Clientes:  starts_with(email, 'load-<runId>-u'), terminado en '@example.com',
 *                con longitud exacta y cinco dígitos tras la "u" (el formato que
 *                genera plan.mjs: load-<runId>-u00001@example.com).
 *
 * Por qué no puede coincidir con otro run-id: el run-id solo admite [a-z0-9]
 * (sin guiones). En el prefijo 'load-abc123-u' el carácter que sigue al run-id
 * es obligatoriamente '-'; un correo de la corrida abc1234 tiene '4' en esa
 * posición ('load-abc1234-u...'), y ningún run-id puede contener '-' para
 * "absorber" el resto del prefijo. Los SKU y slugs se comparan por igualdad.
 *
 * Solo se tocan esos datos (todo con UPDATE, sin DELETE). Las reservas activas
 * de clientes ajenos sobre los SKU de la corrida se cuentan pero no se liberan.
 */
import { assertRunId, SKU_ROLES } from './plan.mjs';

const EMAIL_DOMAIN = '@example.com';
const USER_NUMBER_DIGITS = 5;

/** Parámetros SQL que identifican la corrida. */
export function runCriteria(runId) {
  assertRunId(runId);
  const userPrefix = `load-${runId}-u`;
  return {
    run_id: runId,
    user_prefix: userPrefix,
    user_email_len: userPrefix.length + USER_NUMBER_DIGITS + EMAIL_DOMAIN.length,
    slugs: SKU_ROLES.map((role) => `load-${runId}-${role}`),
  };
}

/** Equivalente en JS del predicado SQL de clientes (para pruebas y reportes). */
export function isRunUserEmail(email, runId) {
  const { user_prefix: prefix, user_email_len: length } = runCriteria(runId);
  const number = email.slice(prefix.length, prefix.length + USER_NUMBER_DIGITS);
  return email.startsWith(prefix)
    && email.endsWith(EMAIL_DOMAIN)
    && email.length === length
    && [...number].every((char) => char >= '0' && char <= '9');
}

// Predicado SQL de clientes de la corrida (alias u = identity.users).
const RUN_USER_PREDICATE = `
  starts_with(u.email, :'user_prefix')
  AND right(u.email, ${EMAIL_DOMAIN.length}) = '${EMAIL_DOMAIN}'
  AND length(u.email) = :'user_email_len'::int
  AND translate(substr(u.email, length(:'user_prefix') + 1, ${USER_NUMBER_DIGITS}), '0123456789', '') = ''`;

/**
 * Mínimo obligatorio, idempotente: desactiva SKU y productos de la corrida
 * para que no queden visibles en el catálogo. Devuelve conteos.
 */
export function deactivateRunFixtures(db, runId) {
  const criteria = runCriteria(runId);
  return db.scriptJson(`
    WITH s AS (
      SELECT id, active FROM catalog.skus
       WHERE attributes->>'loadRunId' = :'run_id'
       ORDER BY id FOR UPDATE
    ), p AS (
      SELECT id, active FROM catalog.products
       WHERE slug IN (SELECT jsonb_array_elements_text(:'slugs'::jsonb))
       ORDER BY id FOR UPDATE
    ), us AS (
      UPDATE catalog.skus k SET active = false, updated_at = now()
        FROM s WHERE k.id = s.id AND s.active RETURNING k.id
    ), up AS (
      UPDATE catalog.products x SET active = false, updated_at = now()
        FROM p WHERE x.id = p.id AND p.active RETURNING x.id
    )
    SELECT jsonb_build_object(
      'skus', jsonb_build_object(
        'found', (SELECT count(*) FROM s),
        'deactivated', (SELECT count(*) FROM us),
        'alreadyInactive', (SELECT count(*) FROM s WHERE NOT s.active)),
      'products', jsonb_build_object(
        'found', (SELECT count(*) FROM p),
        'deactivated', (SELECT count(*) FROM up),
        'alreadyInactive', (SELECT count(*) FROM p WHERE NOT p.active)));
  `, { run_id: criteria.run_id, slugs: criteria.slugs });
}

/**
 * Libera las reservas ACTIVE de los clientes de la corrida, con la misma
 * semántica y orden de bloqueo que ReservationsStore.releaseReservation:
 * reserva → saldos (por sku_id, location_id) → reserved -= cantidad →
 * RELEASED (o EXPIRED si ya venció). Idempotente: una segunda ejecución no
 * encuentra reservas activas y no toca saldos.
 */
export function releaseRunReservations(db, runId) {
  const criteria = runCriteria(runId);
  return db.scriptJson(`
    SELECT count(*) FROM (
      SELECT r.id FROM inventory.reservations r
        JOIN identity.users u ON u.id = r.customer_id
       WHERE ${RUN_USER_PREDICATE} AND r.status = 'ACTIVE'
       ORDER BY r.id FOR UPDATE OF r
    ) AS locked_reservations;

    SELECT count(*) FROM (
      SELECT b.id FROM inventory.inventory_balances b
       WHERE (b.sku_id, b.location_id) IN (
         SELECT ri.sku_id, ri.location_id
           FROM inventory.reservation_items ri
           JOIN inventory.reservations r ON r.id = ri.reservation_id
           JOIN identity.users u ON u.id = r.customer_id
          WHERE ${RUN_USER_PREDICATE} AND r.status = 'ACTIVE')
       ORDER BY b.sku_id, b.location_id FOR UPDATE OF b
    ) AS locked_balances;

    WITH run_users AS (
      SELECT u.id FROM identity.users u WHERE ${RUN_USER_PREDICATE}
    ), act AS (
      SELECT r.id, r.expires_at FROM inventory.reservations r
       WHERE r.customer_id IN (SELECT id FROM run_users) AND r.status = 'ACTIVE'
    ), items AS (
      SELECT ri.sku_id, ri.location_id, sum(ri.quantity)::int AS qty
        FROM inventory.reservation_items ri
       WHERE ri.reservation_id IN (SELECT id FROM act)
       GROUP BY ri.sku_id, ri.location_id
    ), bal AS (
      UPDATE inventory.inventory_balances b
         SET reserved = b.reserved - items.qty, updated_at = now()
        FROM items
       WHERE b.sku_id = items.sku_id AND b.location_id = items.location_id
      RETURNING b.id
    ), rel AS (
      UPDATE inventory.reservations r
         SET status = CASE WHEN act.expires_at <= now() THEN 'EXPIRED' ELSE 'RELEASED' END,
             updated_at = now()
        FROM act WHERE r.id = act.id
      RETURNING r.status
    )
    SELECT jsonb_build_object(
      'runUsers', (SELECT count(*) FROM run_users),
      'released', (SELECT count(*) FROM rel WHERE status = 'RELEASED'),
      'expired', (SELECT count(*) FROM rel WHERE status = 'EXPIRED'),
      'unitsReleased', coalesce((SELECT sum(qty) FROM items), 0),
      'balancesUpdated', (SELECT count(*) FROM bal),
      'alreadyClosed', (SELECT count(*) FROM inventory.reservations r
                         WHERE r.customer_id IN (SELECT id FROM run_users) AND r.status <> 'ACTIVE'),
      'foreignActiveOnRunSkus', (SELECT count(DISTINCT r.id) FROM inventory.reservations r
                                   JOIN inventory.reservation_items ri ON ri.reservation_id = r.id
                                   JOIN catalog.skus s ON s.id = ri.sku_id
                                  WHERE s.attributes->>'loadRunId' = :'run_id' AND r.status = 'ACTIVE'
                                    AND r.customer_id NOT IN (SELECT id FROM run_users)));
  `, { run_id: criteria.run_id, user_prefix: criteria.user_prefix, user_email_len: criteria.user_email_len });
}

/**
 * Desactiva (sin borrar) los clientes de la corrida y revoca sus sesiones de
 * refresh, con el mismo criterio exacto de correo. Idempotente.
 *   - is_active = false: login, refresh y /auth/me rechazan la cuenta.
 *   - identity.sessions: revoked_at = now(), revocation_reason = 'LOAD_CLEANUP'
 *     (la misma forma en que la API revoca en logout), sin DELETE.
 * Un access token ya emitido sigue siendo válido hasta su vencimiento
 * (JWT_ACCESS_TTL_SECONDS) en los endpoints que solo verifican la firma.
 */
export function deactivateRunUsers(db, runId) {
  const criteria = runCriteria(runId);
  return db.scriptJson(`
    WITH ru AS (
      SELECT u.id, u.is_active FROM identity.users u
       WHERE ${RUN_USER_PREDICATE}
       ORDER BY u.id FOR UPDATE
    ), du AS (
      UPDATE identity.users x SET is_active = false, updated_at = now()
        FROM ru WHERE x.id = ru.id AND ru.is_active RETURNING x.id
    ), ds AS (
      UPDATE identity.sessions s SET revoked_at = now(), revocation_reason = 'LOAD_CLEANUP'
       WHERE s.user_id IN (SELECT id FROM ru) AND s.revoked_at IS NULL
      RETURNING s.id
    )
    SELECT jsonb_build_object(
      'found', (SELECT count(*) FROM ru),
      'deactivated', (SELECT count(*) FROM du),
      'alreadyInactive', (SELECT count(*) FROM ru WHERE NOT ru.is_active),
      'sessionsRevoked', (SELECT count(*) FROM ds));
  `, { user_prefix: criteria.user_prefix, user_email_len: criteria.user_email_len });
}

/**
 * Saldos de los SKU de la corrida y coherencia. Igual que ReservationsStore:
 * una reserva ACTIVE ocupa "reserved"; al consumirse (CONSUMED, la orden ya se
 * creó) lo sigue ocupando hasta el despacho físico (fulfill), que descuenta
 * physical y reserved y deja el movimiento 'reservation-fulfill:<reserva>:<sku>'.
 * Por eso reserved debe ser ACTIVE + CONSUMED sin despachar, y no superar physical.
 */
export function runStockSnapshot(db, runId) {
  const criteria = runCriteria(runId);
  return db.query(`
    SELECT s.code, s.active, b.location_id, b.physical, b.reserved,
           b.physical - b.reserved AS available,
           coalesce((SELECT sum(ri.quantity)::int
                       FROM inventory.reservation_items ri
                       JOIN inventory.reservations r ON r.id = ri.reservation_id
                      WHERE r.status = 'ACTIVE' AND ri.sku_id = s.id AND ri.location_id = b.location_id), 0) AS active_reserved,
           coalesce((SELECT sum(ri.quantity)::int
                       FROM inventory.reservation_items ri
                       JOIN inventory.reservations r ON r.id = ri.reservation_id
                      WHERE r.status = 'CONSUMED' AND ri.sku_id = s.id AND ri.location_id = b.location_id
                        AND NOT EXISTS (
                          SELECT 1 FROM inventory.inventory_movements m
                           WHERE m.idempotency_key = 'reservation-fulfill:' || r.id::text || ':' || ri.sku_id::text)), 0) AS consumed_pending_fulfillment
      FROM catalog.skus s
      LEFT JOIN inventory.inventory_balances b ON b.sku_id = s.id
     WHERE s.attributes->>'loadRunId' = :'run_id'
     ORDER BY s.code, b.location_id
  `, { run_id: criteria.run_id }).map((row) => ({
    ...row,
    coherent: row.physical === null
      || (row.reserved === row.active_reserved + row.consumed_pending_fulfillment && row.reserved <= row.physical),
  }));
}
