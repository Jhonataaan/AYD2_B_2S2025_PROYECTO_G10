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
  try {
    const token = await getAdminToken();
    const res = await fetch(`${BASE_URL}/api/admin/erp-simulator/reset`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) {
      console.warn(`Aviso al resetear simulador ERP (status ${res.status})`);
      return null;
    }
    return res.json();
  } catch (error) {
    console.warn('Aviso: no se pudo resetear simulador ERP por API:', error.message);
    return null;
  }
}

/**
 * Sincroniza y asegura el estado de la base de datos para todas las pruebas E2E.
 * Asegura usuarios dedicados con perfiles en identity.users e identity.customers:
 * - qa-elegible@megastore.com: 4 compras pagadas en ERP simulator.
 * - qa-sin-historial@megastore.com: 0 compras en ERP simulator.
 * - qa-moroso@megastore.com: 4 compras, 3 pagadas, 1 impaga en ERP simulator.
 * Y asegura stock disponible en inventario para que las pruebas no fallen por stock agotado.
 */
function ensureFixturesState() {
  const sql = `
    -- 1. Asegurar usuarios dedicados e independientes para pruebas E2E de Crédito
    DO $$
    DECLARE
      v_hash TEXT := '$argon2id$v=19$m=19456,p=1,t=2$gfeyJtrGKzwPjq12bC2cJg$X1NoJD7woKat2FfWj/xFRKSZ1NYVJ1m/BQFm/htj72g';
    BEGIN
      -- Si existían usuarios antiguos con estos correos pero diferente ID, renombrar para evitar colisión de unique constraint
      UPDATE identity.users 
      SET email = concat('old_', floor(random()*100000)::text, '_', email),
          identifier = concat('old_', floor(random()*100000)::text, '_', identifier)
      WHERE email IN ('qa-elegible@megastore.com', 'qa-sin-historial@megastore.com', 'qa-moroso@megastore.com')
        AND id NOT IN ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333');

      -- Insertar o actualizar los 3 usuarios E2E con IDs fijos deterministas y el usuario admin
      INSERT INTO identity.users (id, email, identifier, password_hash, full_name, channel, is_active)
      VALUES
        ('11111111-1111-4111-8111-111111111111', 'qa-elegible@megastore.com', 'qa-elegible-01', v_hash, 'Cliente QA Elegible', 'WEB', true),
        ('22222222-2222-4222-8222-222222222222', 'qa-sin-historial@megastore.com', 'qa-sin-hist-01', v_hash, 'Cliente QA Sin Historial', 'WEB', true),
        ('33333333-3333-4333-8333-333333333333', 'qa-moroso@megastore.com', 'qa-moroso-01', v_hash, 'Cliente QA Moroso', 'WEB', true),
        ('00000000-0000-4000-8000-000000000001', 'admin@megastore.com', '202010006', v_hash, 'Administrador técnico', 'INTERNAL', true)
      ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        identifier = EXCLUDED.identifier,
        password_hash = EXCLUDED.password_hash,
        full_name = EXCLUDED.full_name,
        is_active = true;

      -- Asegurar credenciales y rol para admin@megastore.com incluso si existía con otro UUID
      UPDATE identity.users
      SET password_hash = v_hash, is_active = true
      WHERE email = 'admin@megastore.com';

      -- Asignar rol CLIENT y ADMIN
      INSERT INTO identity.user_roles (user_id, role_id)
      VALUES
        ('11111111-1111-4111-8111-111111111111', 'CLIENT'),
        ('22222222-2222-4222-8222-222222222222', 'CLIENT'),
        ('33333333-3333-4333-8333-333333333333', 'CLIENT')
      ON CONFLICT DO NOTHING;

      INSERT INTO identity.user_roles (user_id, role_id)
      SELECT id, 'ADMIN' FROM identity.users WHERE email = 'admin@megastore.com'
      ON CONFLICT DO NOTHING;

      -- Eliminar perfiles de clientes previos si existían con otro ID para estos usuarios
      DELETE FROM identity.customers WHERE user_id IN (
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
        '33333333-3333-4333-8333-333333333333'
      );

      -- Recrear perfiles de cliente en identity.customers
      INSERT INTO identity.customers (id, user_id, nit, cui, phone, address)
      VALUES
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'CF', '1111222230101', '+502 5555-1234', 'Avenida Las Américas 12-34 Zona 14'),
        ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'CF', '2222333340101', '+502 4444-5566', 'Calzada Roosevelt 22-00 Zona 11'),
        ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '33333333-3333-4333-8333-333333333333', 'CF', '3333444450101', '+502 3333-2211', '7ma Avenida 10-20 Zona 9');
    END $$;

    -- 2. Limpiar carritos previos
    DELETE FROM cart.cart_items;
    DELETE FROM cart.carts;

    -- 3. Limpiar ventas y pagos previos del simulador ERP (pagos primero por FK)
    DELETE FROM erp_simulator.customer_payments;
    DELETE FROM erp_simulator.customer_sales;

    -- 4. Sembrar compras para el cliente elegible tanto en customerId como en userId: 4 compras pagadas
    INSERT INTO erp_simulator.customer_sales (order_id, customer_id, idempotency_key, amount_minor, currency, occurred_at)
    VALUES
      ('ord-qa-c-01', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'idem-qa-c-01', 100000, 'GTQ', NOW() - INTERVAL '25 days'),
      ('ord-qa-c-02', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'idem-qa-c-02', 100000, 'GTQ', NOW() - INTERVAL '20 days'),
      ('ord-qa-c-03', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'idem-qa-c-03', 100000, 'GTQ', NOW() - INTERVAL '15 days'),
      ('ord-qa-c-04', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'idem-qa-c-04', 100000, 'GTQ', NOW() - INTERVAL '10 days'),
      ('ord-qa-u-01', '11111111-1111-4111-8111-111111111111', 'idem-qa-u-01', 100000, 'GTQ', NOW() - INTERVAL '25 days'),
      ('ord-qa-u-02', '11111111-1111-4111-8111-111111111111', 'idem-qa-u-02', 100000, 'GTQ', NOW() - INTERVAL '20 days'),
      ('ord-qa-u-03', '11111111-1111-4111-8111-111111111111', 'idem-qa-u-03', 100000, 'GTQ', NOW() - INTERVAL '15 days'),
      ('ord-qa-u-04', '11111111-1111-4111-8111-111111111111', 'idem-qa-u-04', 100000, 'GTQ', NOW() - INTERVAL '10 days');

    INSERT INTO erp_simulator.customer_payments (order_id, customer_id, idempotency_key, paid_at)
    VALUES
      ('ord-qa-c-01', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'pay-qa-c-01', NOW() - INTERVAL '24 days'),
      ('ord-qa-c-02', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'pay-qa-c-02', NOW() - INTERVAL '19 days'),
      ('ord-qa-c-03', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'pay-qa-c-03', NOW() - INTERVAL '14 days'),
      ('ord-qa-c-04', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'pay-qa-c-04', NOW() - INTERVAL '9 days'),
      ('ord-qa-u-01', '11111111-1111-4111-8111-111111111111', 'pay-qa-u-01', NOW() - INTERVAL '24 days'),
      ('ord-qa-u-02', '11111111-1111-4111-8111-111111111111', 'pay-qa-u-02', NOW() - INTERVAL '19 days'),
      ('ord-qa-u-03', '11111111-1111-4111-8111-111111111111', 'pay-qa-u-03', NOW() - INTERVAL '14 days'),
      ('ord-qa-u-04', '11111111-1111-4111-8111-111111111111', 'pay-qa-u-04', NOW() - INTERVAL '9 days');

    -- 5. Sembrar compras para el cliente moroso (ambos IDs): 4 compras, 3 pagadas, 1 impaga
    INSERT INTO erp_simulator.customer_sales (order_id, customer_id, idempotency_key, amount_minor, currency, occurred_at)
    VALUES
      ('ord-qa-mor-c-01', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'idem-qa-mor-c-01', 50000, 'GTQ', NOW() - INTERVAL '10 days'),
      ('ord-qa-mor-c-02', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'idem-qa-mor-c-02', 60000, 'GTQ', NOW() - INTERVAL '8 days'),
      ('ord-qa-mor-c-03', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'idem-qa-mor-c-03', 70000, 'GTQ', NOW() - INTERVAL '5 days'),
      ('ord-qa-mor-c-04', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'idem-qa-mor-c-04', 80000, 'GTQ', NOW() - INTERVAL '2 days'),
      ('ord-qa-mor-u-01', '33333333-3333-4333-8333-333333333333', 'idem-qa-mor-u-01', 50000, 'GTQ', NOW() - INTERVAL '10 days'),
      ('ord-qa-mor-u-02', '33333333-3333-4333-8333-333333333333', 'idem-qa-mor-u-02', 60000, 'GTQ', NOW() - INTERVAL '8 days'),
      ('ord-qa-mor-u-03', '33333333-3333-4333-8333-333333333333', 'idem-qa-mor-u-03', 70000, 'GTQ', NOW() - INTERVAL '5 days'),
      ('ord-qa-mor-u-04', '33333333-3333-4333-8333-333333333333', 'idem-qa-mor-u-04', 80000, 'GTQ', NOW() - INTERVAL '2 days');

    INSERT INTO erp_simulator.customer_payments (order_id, customer_id, idempotency_key, paid_at)
    VALUES
      ('ord-qa-mor-c-01', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'pay-qa-mor-c-01', NOW() - INTERVAL '9 days'),
      ('ord-qa-mor-c-02', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'pay-qa-mor-c-02', NOW() - INTERVAL '7 days'),
      ('ord-qa-mor-c-03', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'pay-qa-mor-c-03', NOW() - INTERVAL '4 days'),
      ('ord-qa-mor-u-01', '33333333-3333-4333-8333-333333333333', 'pay-qa-mor-u-01', NOW() - INTERVAL '9 days'),
      ('ord-qa-mor-u-02', '33333333-3333-4333-8333-333333333333', 'pay-qa-mor-u-02', NOW() - INTERVAL '7 days'),
      ('ord-qa-mor-u-03', '33333333-3333-4333-8333-333333333333', 'pay-qa-mor-u-03', NOW() - INTERVAL '4 days');

    -- 6. Asegurar inventario disponible para pruebas (restablecer balances y limpiar reservas previas)
    DELETE FROM inventory.reservation_items;
    DELETE FROM inventory.reservations;
    INSERT INTO inventory.inventory_balances (sku_id, location_id, physical, reserved)
    SELECT s.id, l.id, 100, 0
    FROM catalog.skus s
    CROSS JOIN (SELECT id FROM inventory.locations WHERE id IN ('DC-01', 'DC-02', 'STORE-01')) l
    ON CONFLICT (sku_id, location_id) DO UPDATE SET physical = GREATEST(inventory.inventory_balances.physical, 100), reserved = 0;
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
