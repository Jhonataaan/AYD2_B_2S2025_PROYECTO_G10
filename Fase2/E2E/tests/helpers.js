const { expect } = require('@playwright/test');
const { execSync } = require('child_process');

const ADMIN_EMAIL = 'qa-admin@megastore.com';
const ADMIN_PASSWORD = '123456';
const BASE_URL = process.env.BASE_URL || 'http://localhost:8080';

/**
 * Inicia sesión en la plataforma con las credenciales indicadas.
 * @param {import('@playwright/test').Page} page
 * @param {string} email
 * @param {string} password
 */
async function loginAs(page, email, password) {
  await page.goto('/login');
  await page.waitForLoadState('domcontentloaded');

  // Llenar formulario de login (soporta identifier o email)
  const identifierInput = page.locator('#identifier, input[name="identifier"], input[type="email"], input[name="email"]');
  await expect(identifierInput.first()).toBeVisible({ timeout: 15000 });
  await identifierInput.first().fill(email);

  const passwordInput = page.locator('#password, input[name="password"], input[type="password"]');
  await passwordInput.first().fill(password);
  
  // Submit
  await page.click('button[type="submit"]');

  // Esperar redirección tras inicio exitoso
  await page.waitForTimeout(1000);
}

/**
 * Cierra la sesión activa actual limpiando los tokens de sesión.
 * @param {import('@playwright/test').Page} page
 */
async function logout(page) {
  await page.evaluate(() => {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {}
  });
  try {
    await page.context().clearCookies();
  } catch {}

  await page.goto('/login');
  await page.waitForLoadState('domcontentloaded');
}

/**
 * Agrega el primer producto disponible del catálogo al carrito.
 * @param {import('@playwright/test').Page} page
 */
async function addFirstAvailableProduct(page) {
  await page.goto('/products');
  await page.waitForLoadState('domcontentloaded');

  const productCards = page.locator('a[href*="/products/"]');
  await expect(productCards.first()).toBeVisible({ timeout: 15000 });
  await productCards.first().click();

  await page.waitForLoadState('domcontentloaded');
  const addToCartBtn = page.locator('button:has-text("Agregar al carrito"), button:has-text("Añadir al carrito")');
  await expect(addToCartBtn.first()).toBeVisible({ timeout: 15000 });
  await addToCartBtn.first().click();
  await page.waitForTimeout(1000);
}

/**
 * Completa el formulario de entrega en /checkout y navega a la pantalla de revisión final.
 * @param {import('@playwright/test').Page} page
 */
async function fillCheckoutDelivery(page, options = {}) {
  await page.goto('/checkout');

  // Nombre destinatario (auto-espera con waitFor)
  const recipientInput = page.locator('#recipientName, input[placeholder*="nombre" i]');
  await recipientInput.first().waitFor({ state: 'visible', timeout: 15000 });
  await recipientInput.first().fill(options.name || 'Cliente Prueba');

  // Teléfono de contacto
  const phoneInput = page.locator('#phone, input[type="tel"]');
  await phoneInput.first().waitFor({ state: 'visible', timeout: 15000 });
  await phoneInput.first().fill(options.phone || '55551234');

  // Dirección si es envío a domicilio
  const addressInput = page.locator('#addressLine, textarea[name="addressLine"]');
  if (await addressInput.first().isVisible({ timeout: 3000 }).catch(() => false)) {
    await addressInput.first().fill(options.address || '12 Calle 5-43 Zona 1');
  }

  // Continuar a Revisión
  const continueBtn = page.locator('button:has-text("Continuar a Revisión"), button:has-text("Continuar"), button[type="submit"]');
  await expect(continueBtn.first()).toBeVisible({ timeout: 10000 });
  await continueBtn.first().click();

  // Esperar a llegar a /checkout/review
  await page.waitForURL(/\/checkout\/review/, { timeout: 20000 });
}
const {
  queryDatabase,
  getAdminToken,
  setErpScenario,
  resetErp,
  ensureFixturesState,
} = require('./fixtures-setup');

module.exports = {
  loginAs,
  logout,
  addFirstAvailableProduct,
  fillCheckoutDelivery,
  queryDatabase,
  getAdminToken,
  setErpScenario,
  resetErp,
  ensureFixturesState,
};
