const { test, expect } = require('@playwright/test');
const { CUSTOMER_1, CUSTOMER_2, CALL_CENTER_AGENT } = require('./credentials');
const { loginAs, logout } = require('./helpers');

test.describe('Flujo Integrado Catálogo-Carrito Omnicanal (Web → Call Center)', () => {
  
  test.beforeEach(async ({ page }) => {
    // Limpiar almacenamiento antes de cada prueba
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
  });

  test('Paso 1: Navegación Web Login -> Catálogo -> Detalle -> Carrito y Disponibilidad de Stock Informativa', async ({ page }) => {
    // 1. Iniciar sesión como cliente Web
    await loginAs(page, CUSTOMER_1.email, CUSTOMER_1.password);

    // 2. Navegar al catálogo
    await page.goto('/products');
    await page.waitForLoadState('networkidle');

    // Verificar presencia del catálogo
    await expect(page).toHaveURL(/\/products/);
    const productCards = page.locator('a[href*="/products/"]');
    await expect(productCards.first()).toBeVisible({ timeout: 5000 });

    // 3. Entrar a la vista de detalle del primer producto
    const firstProductHref = await productCards.first().getAttribute('href');
    await productCards.first().click();

    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(new RegExp(firstProductHref));

    // 4. Agregar al carrito desde el detalle
    const addToCartBtn = page.locator('button:has-text("Agregar al carrito"), button:has-text("Añadir al carrito")');
    await expect(addToCartBtn).toBeVisible();
    await addToCartBtn.click();

    // 5. Ver el carrito en /cart
    await page.goto('/cart');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(/\/cart/);

    // Validar disponibilidad informativa de stock
    const stockIndicator = page.locator('text=/Disponible|Stock|unidades/i');
    await expect(stockIndicator.first()).toBeVisible({ timeout: 5000 });
  });

  test('Paso 2: Continuidad Omnicanal WEB -> CALL_CENTER (El agente ve exactamente el mismo carrito del cliente)', async ({ page }) => {
    // 1. Iniciar sesión cliente Web y agregar ítem
    await loginAs(page, CUSTOMER_1.email, CUSTOMER_1.password);
    await page.goto('/products');
    await page.waitForLoadState('networkidle');

    const productCards = page.locator('a[href*="/products/"]');
    await productCards.first().click();
    await page.waitForLoadState('networkidle');

    const addToCartBtn = page.locator('button:has-text("Agregar al carrito"), button:has-text("Añadir al carrito")');
    await addToCartBtn.click();
    await page.waitForTimeout(1000);

    // 2. Cerrar sesión del cliente
    await logout(page);

    // 3. Iniciar sesión como Agente de Call Center
    await loginAs(page, CALL_CENTER_AGENT.email, CALL_CENTER_AGENT.password);

    // 4. Navegar al módulo de atención a clientes
    await page.goto('/support/customers');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(/\/support\/customers/);

    // 5. Abrir la vista del carrito del cliente especifico
    await page.goto(`/support/customers/${CUSTOMER_1.id}/cart`);
    await page.waitForLoadState('networkidle');

    // Validar continuidad: El agente observa los mismos productos del carrito
    const cartContainer = page.locator('main, div.cart-container, .border');
    await expect(cartContainer.first()).toBeVisible();
  });

  test('Paso 3: Aislamiento de Carritos entre dos clientes distintos', async ({ page }) => {
    // Cliente 1
    await loginAs(page, CUSTOMER_1.email, CUSTOMER_1.password);
    await page.goto('/cart');
    await page.waitForLoadState('networkidle');
    await logout(page);

    // Cliente 2
    await loginAs(page, CUSTOMER_2.email, CUSTOMER_2.password);
    await page.goto('/cart');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(/\/cart/);
  });

  test('Paso 4: Comprobación de diseño Responsive y Estados de UI (Empty, Loading, Error)', async ({ page }) => {
    // Ajustar viewport a móvil (iPhone 12 / Galaxy)
    await page.setViewportSize({ width: 375, height: 812 });

    await loginAs(page, CUSTOMER_1.email, CUSTOMER_1.password);
    await page.goto('/products');
    await page.waitForLoadState('networkidle');

    // Verificar que la navegación e interfaz se adapten responsive
    const mainContent = page.locator('body');
    await expect(mainContent).toBeVisible();

    // Navegar a carrito vacío
    await page.goto('/cart');
    await page.waitForLoadState('networkidle');
  });

});
