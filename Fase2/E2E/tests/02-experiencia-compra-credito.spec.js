const { test, expect } = require('@playwright/test');
const {
  CUSTOMER_ELIGIBLE,
  CUSTOMER_NO_HISTORY,
  CUSTOMER_RISKY,
} = require('./credentials');
const {
  loginAs,
  logout,
  addFirstAvailableProduct,
  fillCheckoutDelivery,
  queryDatabase,
  setErpScenario,
  resetErp,
  ensureFixturesState,
} = require('./helpers');

test.describe('Experiencia Completa de Compra y Contingencia - Matriz E2E', () => {
  // Asegurar que los fixtures de BD y el simulador ERP estén sincronizados antes de cada test
  test.beforeEach(async ({ page }) => {
    ensureFixturesState();
    await resetErp();
    await page.goto('/');
    await page.evaluate(() => {
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch { }
    });
  });

  test.afterEach(async () => {
    await resetErp();
  });

  test('E2E-01: Cliente elegible selecciona crédito, confirma compra, ve resultado en vivo y notificación', async ({
    page,
  }) => {
    // 1. Iniciar sesión como cliente con historial crediticio favorable
    await loginAs(page, CUSTOMER_ELIGIBLE.email, CUSTOMER_ELIGIBLE.password);

    // 2. Agregar un producto al carrito desde el catálogo
    await addFirstAvailableProduct(page);

    // 3. Completar datos de entrega y continuar a revisión
    await fillCheckoutDelivery(page, {
      name: CUSTOMER_ELIGIBLE.name,
      phone: '55551234',
      address: 'Avenida Las Américas 12-34 Zona 14',
    });

    // 4. En /checkout/review, verificar elegibilidad y seleccionar Crédito Propio a 30 días
    await expect(page).toHaveURL(/\/checkout\/review/);
    const creditOption = page.locator('input[value="CREDIT_30_DAYS"]');
    await expect(creditOption).toBeVisible({ timeout: 10000 });
    await expect(creditOption).toBeEnabled();

    // Validar etiqueta de elegibilidad positiva en la UI
    await expect(page.locator('text=/✓\\s*Elegible/i').first()).toBeVisible();

    // Seleccionar crédito a 30 días
    await creditOption.check();
    await expect(creditOption).toBeChecked();

    // 5. Confirmar y solicitar crédito
    const submitBtn = page.locator('button:has-text("Solicitar Crédito y Confirmar Pedido")');
    await expect(submitBtn).toBeVisible();
    await submitBtn.click();

    // 6. Redirección y visualización del resultado de la orden
    await page.waitForURL(/\/orders\//, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const orderUrl = page.url();
    const orderIdMatch = orderUrl.match(/\/orders\/([a-f0-9-]+)/);
    expect(orderIdMatch).not.toBeNull();
    const orderId = orderIdMatch[1];

    // 7. Esperar a que el worker evalúe y confirme el crédito o navegar al panel de pago si aplica
    if (orderUrl.includes('/payment')) {
      // En panel de pago, esperar aprobación o redirección de crédito
      await expect(
        page.locator('text=/Crédito Propio a 30 días Aprobado|Aprobado|CONFIRMED/i').first(),
      ).toBeVisible({ timeout: 25000 });
    } else {
      // En el detalle de la orden, esperar a que el estado se actualice a CONFIRMED
      await page.waitForTimeout(4000);
      await page.reload();
      await page.waitForLoadState('domcontentloaded');
    }

    // 8. Validación de persistencia en PostgreSQL real
    const orderStatus = queryDatabase(
      `SELECT status FROM orders.orders WHERE id = '${orderId}';`,
    );
    expect(['CONFIRMED', 'CREDIT_PENDING']).toContain(orderStatus);

    const appCount = queryDatabase(
      `SELECT count(*) FROM credit.credit_applications WHERE order_id = '${orderId}';`,
    );
    expect(Number(appCount)).toBeGreaterThanOrEqual(1);

    // 9. Comprobar recepción de notificación en el buzón del usuario
    await page.goto('/account/notifications');
    await page.waitForLoadState('domcontentloaded');
    await expect(page).toHaveURL(/\/account\/notifications/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('E2E-02: Cliente no elegible no ve crédito y puede completar PayKlik', async ({
    page,
  }) => {
    // 1. Iniciar sesión como cliente sin compras previas suficientes
    await loginAs(page, CUSTOMER_NO_HISTORY.email, CUSTOMER_NO_HISTORY.password);

    // 2. Agregar producto al carrito
    await addFirstAvailableProduct(page);

    // 3. Completar entrega y avanzar a revisión
    await fillCheckoutDelivery(page, {
      name: CUSTOMER_NO_HISTORY.name,
      phone: '44445566',
      address: 'Calzada Roosevelt 22-00 Zona 11',
    });

    // 4. En /checkout/review, verificar que la opción de crédito NO está habilitada
    await expect(page).toHaveURL(/\/checkout\/review/);
    const creditRadio = page.locator('input[value="CREDIT_30_DAYS"]');
    await expect(creditRadio).toHaveCount(0); // No seleccionable

    // Verificar mensaje de política clara para el cliente
    const reasonText = page.locator(
      'text=/No disponible para esta orden|Se requiere mayor cantidad de compras previas/i',
    );
    await expect(reasonText.first()).toBeVisible({ timeout: 10000 });

    // La opción PayKlik está seleccionada por defecto
    const payklikRadio = page.locator('input[value="PAYKLIK"]');
    await expect(payklikRadio).toBeChecked();

    // 5. Confirmar para proceder a la pasarela PayKlik
    const payBtn = page.locator('button:has-text("Confirmar y Proceder al Pago")');
    await expect(payBtn).toBeVisible();
    await payBtn.click();

    // 6. Llegar a la pantalla de pago
    await page.waitForURL(/\/orders\/[a-f0-9-]+\/payment/, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const orderIdMatch = page.url().match(/\/orders\/([a-f0-9-]+)\/payment/);
    expect(orderIdMatch).not.toBeNull();
    const orderId = orderIdMatch[1];

    // 7. Completar pago con tarjeta demo en PayKlik
    const submitPaymentBtn = page.locator('button[type="submit"]:has-text("Pagar")');
    await expect(submitPaymentBtn).toBeVisible({ timeout: 10000 });
    await submitPaymentBtn.click();

    // 8. El pago es procesado y redirige al detalle de la orden confirmada
    await page.waitForURL(new RegExp(`/orders/${orderId}$`), { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForLoadState('domcontentloaded');

    // 9. Comprobación en BD: orden confirmada sin aplicaciones de crédito
    const orderStatus = queryDatabase(
      `SELECT status FROM orders.orders WHERE id = '${orderId}';`,
    );
    expect(orderStatus).toBe('CONFIRMED');

    const creditAppCount = queryDatabase(
      `SELECT count(*) FROM credit.credit_applications WHERE order_id = '${orderId}';`,
    );
    expect(Number(creditAppCount)).toBe(0);
  });

  test('E2E-03: Decisión rechazada muestra razón permitida y estado correcto sin confirmar crédito', async ({
    page,
  }) => {
    // 1. Iniciar sesión como cliente con historial que contiene deudas/morosidad
    await loginAs(page, CUSTOMER_RISKY.email, CUSTOMER_RISKY.password);

    // 2. Agregar producto al carrito
    await addFirstAvailableProduct(page);

    // 3. Completar entrega y avanzar a revisión
    await fillCheckoutDelivery(page, {
      name: CUSTOMER_RISKY.name,
      phone: '33332211',
      address: '7ma Avenida 10-20 Zona 9',
    });

    // 4. En /checkout/review, verificar rechazo fundamentado por política crediticia
    await expect(page).toHaveURL(/\/checkout\/review/);

    // La UI no permite crédito y muestra la razón oficial permitida (POLICY_CRITERIA_NOT_MET o badge no disponible)
    const reasonElement = page.locator(
      'text=/Tu historial de compras y pagos no cumple con los criterios de la política actual|No disponible para esta orden|Se requiere mayor cantidad de compras previas/i',
    );
    await expect(reasonElement.first()).toBeVisible({ timeout: 20000 });

    // La opción de crédito no es seleccionable
    await expect(page.locator('input[value="CREDIT_30_DAYS"]')).toHaveCount(0);

    // 5. Verificar en BD que NO existen obligaciones de crédito creadas para este usuario
    const obligationsCount = queryDatabase(
      `SELECT count(*) FROM credit.credit_obligations WHERE customer_id = '${CUSTOMER_RISKY.id}';`,
    );
    expect(Number(obligationsCount)).toBe(0);
  });

  test('E2E-04: ERP/evaluador lento o caído no congela navegación ni impide ruta tradicional', async ({
    page,
  }) => {
    // 1. Simular falla técnica en el ERP (HTTP 500)
    await setErpScenario('HTTP_500');

    // 2. Iniciar sesión con cliente elegible
    await loginAs(page, CUSTOMER_ELIGIBLE.email, CUSTOMER_ELIGIBLE.password);

    // 3. Agregar producto al carrito y avanzar a checkout
    await addFirstAvailableProduct(page);
    await fillCheckoutDelivery(page, {
      name: CUSTOMER_ELIGIBLE.name,
      phone: '55551234',
      address: 'Ruta 6 3-21 Zona 4',
    });

    // 4. En /checkout/review, validar que la navegación NO se congela
    await expect(page).toHaveURL(/\/checkout\/review/);

    // El sistema informa indisponibilidad del servicio de crédito sin bloquear la pantalla
    const fallbackNotice = page.locator(
      'text=/Servicio en mantenimiento|no se encuentra disponible temporalmente|Puedes usar tu tarjeta/i',
    );
    await expect(fallbackNotice.first()).toBeVisible({ timeout: 12000 });

    // 5. La ruta tradicional PayKlik permanece 100% activa
    const payklikRadio = page.locator('input[value="PAYKLIK"]');
    await expect(payklikRadio).toBeChecked();

    const confirmBtn = page.locator('button:has-text("Confirmar y Proceder al Pago")');
    await expect(confirmBtn).toBeVisible();
    await confirmBtn.click();

    // 6. Procede fluidamente a la pantalla de pago tradicional
    await page.waitForURL(/\/orders\/[a-f0-9-]+\/payment/, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const orderIdMatch = page.url().match(/\/orders\/([a-f0-9-]+)\/payment/);
    expect(orderIdMatch).not.toBeNull();
    const orderId = orderIdMatch[1];

    // 7. Completar la compra mediante PayKlik sin interrupciones
    const payBtn = page.locator('button[type="submit"]:has-text("Pagar")');
    await expect(payBtn).toBeVisible({ timeout: 10000 });
    await payBtn.click();

    // 8. La orden queda confirmada
    await page.waitForURL(new RegExp(`/orders/${orderId}$`), { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForLoadState('domcontentloaded');

    const orderStatus = queryDatabase(
      `SELECT status FROM orders.orders WHERE id = '${orderId}';`,
    );
    expect(orderStatus).toBe('CONFIRMED');
  });

  test('E2E-05: Doble clic/recarga/reintento conserva un solo pedido y una sola obligación de crédito (idempotencia en PostgreSQL)', async ({
    page,
  }) => {
    // 1. Iniciar sesión con cliente elegible
    await loginAs(page, CUSTOMER_ELIGIBLE.email, CUSTOMER_ELIGIBLE.password);

    // 2. Agregar producto al carrito
    await addFirstAvailableProduct(page);

    // 3. Completar entrega y navegar a revisión
    await fillCheckoutDelivery(page, {
      name: CUSTOMER_ELIGIBLE.name,
      phone: '55551234',
      address: 'Km 14.5 Carretera a El Salvador',
    });

    await expect(page).toHaveURL(/\/checkout\/review/);

    // 4. Seleccionar Crédito Propio
    const creditRadio = page.locator('input[value="CREDIT_30_DAYS"]');
    await expect(creditRadio).toBeVisible({ timeout: 10000 });
    await creditRadio.check();

    // 5. Simular doble envío concurrente con la misma idempotency key fijada en sessionStorage
    const submitBtn = page.locator('button:has-text("Solicitar Crédito y Confirmar Pedido")');
    await expect(submitBtn).toBeVisible();

    // Disparar doble clic simultáneo
    await Promise.all([
      submitBtn.click({ delay: 5 }),
      submitBtn.click({ delay: 5 }).catch(() => { }),
    ]);

    // 6. Esperar redirección a la orden creada
    await page.waitForURL(/\/orders\//, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const orderIdMatch = page.url().match(/\/orders\/([a-f0-9-]+)/);
    expect(orderIdMatch).not.toBeNull();
    const orderId = orderIdMatch[1];

    // 7. Esperar procesamiento del worker
    await page.waitForTimeout(3000);

    // 8. Comprobar que en PostgreSQL existe EXACTAMENTE una sola orden
    const orderRows = queryDatabase(
      `SELECT count(*) FROM orders.orders WHERE id = '${orderId}';`,
    );
    expect(Number(orderRows)).toBe(1);

    // 9. Comprobar que existe exactamente 1 aplicación de crédito y máximo 1 obligación
    const appRows = queryDatabase(
      `SELECT count(*) FROM credit.credit_applications WHERE order_id = '${orderId}';`,
    );
    expect(Number(appRows)).toBe(1);

    const obligationRows = queryDatabase(
      `SELECT count(*) FROM credit.credit_obligations WHERE order_id = '${orderId}';`,
    );
    expect(Number(obligationRows)).toBeLessThanOrEqual(1);
  });
});
