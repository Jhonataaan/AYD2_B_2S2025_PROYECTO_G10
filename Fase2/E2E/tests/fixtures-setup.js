const { execSync } = require('child_process');

const ADMIN_EMAIL = 'admin@megastore.com';
const ADMIN_PASSWORD = '123456';
const BASE_URL = process.env.BASE_URL || 'http://localhost:8080';

/**
 * Ejecuta una consulta SQL en PostgreSQL dentro del contenedor Docker.
 * @param {string} sql
 * @returns {string} Resultado en texto
 */
function queryDatabase(sql) {
  try {
    const output = execSync('docker exec -i sgo-logic-postgres-1 psql -U sgo -d sgo -t -A', {
      input: sql,
      encoding: 'utf8',
    });
    return output.trim();
  } catch (error) {
    console.error('Error al ejecutar query SQL:', error.message);
    throw error;
  }
}

/**
 * Obtiene el JWT de administrador desde la API.
 */
async function getAdminToken() {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!res.ok) {
    throw new Error(`Fallo login de admin: ${res.status}`);
  }
  const data = await res.json();
  return data.accessToken;
}

/**
 * Configura el escenario activo en el simulador ERP.
 * @param {'ACCEPTED' | 'HTTP_500' | 'TIMEOUT_AFTER_IMPORT' | 'FAIL_FIRST_N'} scenario
 */
async function setErpScenario(scenario) {
  const token = await getAdminToken();
  const res = await fetch(`${BASE_URL}/api/admin/erp-simulator/scenario`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ scenario }),
  });
  if (!res.ok) {
    throw new Error(`Fallo al configurar escenario ERP: ${res.status}`);
  }
  return res.json();
}

/**
 * Restablece el simulador ERP a ACCEPTED.
 */
async function resetErp() {
  const token = await getAdminToken();
  const res = await fetch(`${BASE_URL}/api/admin/erp-simulator/reset`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    throw new Error(`Fallo al resetear simulador ERP: ${res.status}`);
  }
  return res.json();
}

/**
 * Sincroniza y asegura el estado de la base de datos para todas las pruebas E2E.
 * Mantiene a cliente@megastore.com con 4 compras pagadas y 0 deudas impagas,
 * y a moroso@megastore.com con 4 compras y 1 deuda impaga.
 */
function ensureFixturesState() {
  const sql = `
    -- Limpiar carritos previos
    DELETE FROM cart.cart_items;
    DELETE FROM cart.carts;

    -- Limpiar ventas dinámicas exportadas para evitar contaminación entre pruebas
    DELETE FROM erp_simulator.customer_payments WHERE order_id NOT LIKE 'ord-seed-%' AND order_id NOT LIKE 'ord-mor-%';
    DELETE FROM erp_simulator.customer_sales WHERE order_id NOT LIKE 'ord-seed-%' AND order_id NOT LIKE 'ord-mor-%';

    -- Asegurar 4 compras pagadas a tiempo para cliente@megastore.com (ebb7f5f9-ffea-4cbc-b1ff-e2d5d41e6c6b y 5d125bae-612f-443e-9f05-0552823f5904)
    INSERT INTO erp_simulator.customer_sales (order_id, customer_id, idempotency_key, amount_minor, currency, occurred_at)
    VALUES 
      ('ord-seed-01', 'ebb7f5f9-ffea-4cbc-b1ff-e2d5d41e6c6b', 'idem-seed-01', 100000, 'GTQ', NOW() - INTERVAL '25 days'),
      ('ord-seed-02', 'ebb7f5f9-ffea-4cbc-b1ff-e2d5d41e6c6b', 'idem-seed-02', 100000, 'GTQ', NOW() - INTERVAL '20 days'),
      ('ord-seed-03', 'ebb7f5f9-ffea-4cbc-b1ff-e2d5d41e6c6b', 'idem-seed-03', 100000, 'GTQ', NOW() - INTERVAL '15 days'),
      ('ord-seed-04', 'ebb7f5f9-ffea-4cbc-b1ff-e2d5d41e6c6b', 'idem-seed-04', 100000, 'GTQ', NOW() - INTERVAL '10 days'),
      ('ord-seed-01-u', '5d125bae-612f-443e-9f05-0552823f5904', 'idem-seed-01-u', 100000, 'GTQ', NOW() - INTERVAL '25 days'),
      ('ord-seed-02-u', '5d125bae-612f-443e-9f05-0552823f5904', 'idem-seed-02-u', 100000, 'GTQ', NOW() - INTERVAL '20 days'),
      ('ord-seed-03-u', '5d125bae-612f-443e-9f05-0552823f5904', 'idem-seed-03-u', 100000, 'GTQ', NOW() - INTERVAL '15 days'),
      ('ord-seed-04-u', '5d125bae-612f-443e-9f05-0552823f5904', 'idem-seed-04-u', 100000, 'GTQ', NOW() - INTERVAL '10 days')
    ON CONFLICT (order_id) DO NOTHING;

    INSERT INTO erp_simulator.customer_payments (order_id, customer_id, idempotency_key, paid_at)
    VALUES 
      ('ord-seed-01', 'ebb7f5f9-ffea-4cbc-b1ff-e2d5d41e6c6b', 'pay-seed-01', NOW() - INTERVAL '24 days'),
      ('ord-seed-02', 'ebb7f5f9-ffea-4cbc-b1ff-e2d5d41e6c6b', 'pay-seed-02', NOW() - INTERVAL '19 days'),
      ('ord-seed-03', 'ebb7f5f9-ffea-4cbc-b1ff-e2d5d41e6c6b', 'pay-seed-03', NOW() - INTERVAL '14 days'),
      ('ord-seed-04', 'ebb7f5f9-ffea-4cbc-b1ff-e2d5d41e6c6b', 'pay-seed-04', NOW() - INTERVAL '9 days'),
      ('ord-seed-01-u', '5d125bae-612f-443e-9f05-0552823f5904', 'pay-seed-01-u', NOW() - INTERVAL '24 days'),
      ('ord-seed-02-u', '5d125bae-612f-443e-9f05-0552823f5904', 'pay-seed-02-u', NOW() - INTERVAL '19 days'),
      ('ord-seed-03-u', '5d125bae-612f-443e-9f05-0552823f5904', 'pay-seed-03-u', NOW() - INTERVAL '14 days'),
      ('ord-seed-04-u', '5d125bae-612f-443e-9f05-0552823f5904', 'pay-seed-04-u', NOW() - INTERVAL '9 days')
    ON CONFLICT (order_id) DO NOTHING;

    -- Asegurar cliente moroso con 4 compras y 1 impaga
    INSERT INTO erp_simulator.customer_sales (order_id, customer_id, idempotency_key, amount_minor, currency, occurred_at)
    VALUES 
      ('ord-mor-01', '25d08bcb-f133-47b4-a110-140bcf808426', 'idem-mor-01', 50000, 'GTQ', NOW() - INTERVAL '10 days'),
      ('ord-mor-02', '25d08bcb-f133-47b4-a110-140bcf808426', 'idem-mor-02', 60000, 'GTQ', NOW() - INTERVAL '8 days'),
      ('ord-mor-03', '25d08bcb-f133-47b4-a110-140bcf808426', 'idem-mor-03', 70000, 'GTQ', NOW() - INTERVAL '5 days'),
      ('ord-mor-04', '25d08bcb-f133-47b4-a110-140bcf808426', 'idem-mor-04', 80000, 'GTQ', NOW() - INTERVAL '40 days')
    ON CONFLICT (order_id) DO UPDATE SET occurred_at = EXCLUDED.occurred_at;

    INSERT INTO erp_simulator.customer_payments (order_id, customer_id, idempotency_key, paid_at)
    VALUES 
      ('ord-mor-01', '25d08bcb-f133-47b4-a110-140bcf808426', 'idem-pay-01', NOW() - INTERVAL '9 days'),
      ('ord-mor-02', '25d08bcb-f133-47b4-a110-140bcf808426', 'idem-pay-02', NOW() - INTERVAL '7 days'),
      ('ord-mor-03', '25d08bcb-f133-47b4-a110-140bcf808426', 'idem-pay-03', NOW() - INTERVAL '4 days')
    ON CONFLICT (order_id) DO NOTHING;
  `;

  queryDatabase(sql);
}

module.exports = {
  queryDatabase,
  getAdminToken,
  setErpScenario,
  resetErp,
  ensureFixturesState,
};
