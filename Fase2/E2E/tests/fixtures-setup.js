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
    -- 1. Asegurar usuarios requeridos para los escenarios E2E si no existen en la BD local
    DO $$
    DECLARE
      v_hash TEXT;
      v_user_id UUID;
    BEGIN
      SELECT password_hash INTO v_hash FROM identity.users WHERE email = 'cliente@megastore.com' LIMIT 1;
      IF v_hash IS NULL THEN
        v_hash := '$argon2id$v=19$m=19456,p=1,t=2$gfeyJtrGKzwPjq12bC2cJg$X1NoJD7woKat2FfWj/xFRKSZ1NYVJ1m/BQFm/htj72g';
      END IF;

      -- Usuario sin historial de compras previo (E2E-02)
      IF NOT EXISTS (SELECT 1 FROM identity.users WHERE email = 'j@prueba.com') THEN
        INSERT INTO identity.users (email, identifier, password_hash, full_name, channel)
        VALUES ('j@prueba.com', '202010991', v_hash, 'Juan Sin Historial', 'WEB')
        RETURNING id INTO v_user_id;

        INSERT INTO identity.user_roles (user_id, role_id) VALUES (v_user_id, 'CLIENT') ON CONFLICT DO NOTHING;
        INSERT INTO identity.customers (user_id, nit, cui, phone, address)
        VALUES (v_user_id, 'CF', '2987654320991', '+502 4444-5566', 'Ciudad de Guatemala')
        ON CONFLICT DO NOTHING;
      END IF;

      -- Usuario con historial moroso / impago (E2E-03)
      IF NOT EXISTS (SELECT 1 FROM identity.users WHERE email = 'moroso@megastore.com') THEN
        INSERT INTO identity.users (email, identifier, password_hash, full_name, channel)
        VALUES ('moroso@megastore.com', '202010992', v_hash, 'Cliente Moroso', 'WEB')
        RETURNING id INTO v_user_id;

        INSERT INTO identity.user_roles (user_id, role_id) VALUES (v_user_id, 'CLIENT') ON CONFLICT DO NOTHING;
        INSERT INTO identity.customers (user_id, nit, cui, phone, address)
        VALUES (v_user_id, 'CF', '2987654320992', '+502 3333-2211', 'Ciudad de Guatemala')
        ON CONFLICT DO NOTHING;
      END IF;
    END $$;

    -- 2. Limpiar carritos previos
    DELETE FROM cart.cart_items;
    DELETE FROM cart.carts;

    -- 3. Limpiar ventas y pagos previos (pagos primero para respetar foreign key fk_erp_simulator_payment_sale)
    DELETE FROM erp_simulator.customer_payments;
    DELETE FROM erp_simulator.customer_sales;

    -- 4. Asegurar 4 compras pagadas a tiempo para cliente@megastore.com (resolviendo dinámicamente su UUID real)
    INSERT INTO erp_simulator.customer_sales (order_id, customer_id, idempotency_key, amount_minor, currency, occurred_at)
    SELECT
      v.order_id,
      u.id,
      v.idem_key,
      100000,
      'GTQ',
      v.occurred_at
    FROM identity.users u
    CROSS JOIN (
      VALUES 
        ('ord-seed-01', 'idem-seed-01', NOW() - INTERVAL '25 days'),
        ('ord-seed-02', 'idem-seed-02', NOW() - INTERVAL '20 days'),
        ('ord-seed-03', 'idem-seed-03', NOW() - INTERVAL '15 days'),
        ('ord-seed-04', 'idem-seed-04', NOW() - INTERVAL '10 days')
    ) AS v(order_id, idem_key, occurred_at)
    WHERE u.email = 'cliente@megastore.com';

    INSERT INTO erp_simulator.customer_payments (order_id, customer_id, idempotency_key, paid_at)
    SELECT
      v.order_id,
      u.id,
      v.idem_key,
      v.paid_at
    FROM identity.users u
    CROSS JOIN (
      VALUES 
        ('ord-seed-01', 'pay-seed-01', NOW() - INTERVAL '24 days'),
        ('ord-seed-02', 'pay-seed-02', NOW() - INTERVAL '19 days'),
        ('ord-seed-03', 'pay-seed-03', NOW() - INTERVAL '14 days'),
        ('ord-seed-04', 'pay-seed-04', NOW() - INTERVAL '9 days')
    ) AS v(order_id, idem_key, paid_at)
    WHERE u.email = 'cliente@megastore.com';

    -- 5. Asegurar cliente moroso con 4 compras y 1 impaga (resolviendo dinámicamente su UUID real)
    INSERT INTO erp_simulator.customer_sales (order_id, customer_id, idempotency_key, amount_minor, currency, occurred_at)
    SELECT
      v.order_id,
      u.id,
      v.idem_key,
      v.amount,
      'GTQ',
      v.occurred_at
    FROM identity.users u
    CROSS JOIN (
      VALUES 
        ('ord-mor-01', 'idem-mor-01', 50000, NOW() - INTERVAL '10 days'),
        ('ord-mor-02', 'idem-mor-02', 60000, NOW() - INTERVAL '8 days'),
        ('ord-mor-03', 'idem-mor-03', 70000, NOW() - INTERVAL '5 days'),
        ('ord-mor-04', 'idem-mor-04', 80000, NOW() - INTERVAL '2 days')
    ) AS v(order_id, idem_key, amount, occurred_at)
    WHERE u.email = 'moroso@megastore.com';

    INSERT INTO erp_simulator.customer_payments (order_id, customer_id, idempotency_key, paid_at)
    SELECT
      v.order_id,
      u.id,
      v.idem_key,
      v.paid_at
    FROM identity.users u
    CROSS JOIN (
      VALUES 
        ('ord-mor-01', 'idem-pay-01', NOW() - INTERVAL '9 days'),
        ('ord-mor-02', 'idem-pay-02', NOW() - INTERVAL '7 days'),
        ('ord-mor-03', 'idem-pay-03', NOW() - INTERVAL '4 days')
    ) AS v(order_id, idem_key, paid_at)
    WHERE u.email = 'moroso@megastore.com';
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
