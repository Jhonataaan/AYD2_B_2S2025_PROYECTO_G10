const { expect } = require('@playwright/test');

/**
 * Inicia sesión en la plataforma con las credenciales indicadas.
 * @param {import('@playwright/test').Page} page
 * @param {string} email
 * @param {string} password
 */
async function loginAs(page, email, password) {
  await page.goto('/login');
  await page.waitForLoadState('networkidle');

  // Llenar formulario de login (soporta identifier o email)
  const identifierInput = page.locator('#identifier, input[name="identifier"], input[type="email"], input[name="email"]');
  await expect(identifierInput.first()).toBeVisible({ timeout: 10000 });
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
  // Limpiar almacenamiento local y sesión primero para evitar auto-redirección
  await page.evaluate(() => {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {}
  });
  try {
    await page.context().clearCookies();
  } catch {}

  // Ir a login ya con sesión limpia
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
}

/**
 * Agrega un producto al carrito navegando a la página del producto.
 * @param {import('@playwright/test').Page} page
 * @param {string} productId
 */
async function addProductToCart(page, productId) {
  await page.goto(`/products/${productId}`);
  await page.waitForLoadState('networkidle');

  // Hacer clic en el botón de Agregar al Carrito
  const addToCartBtn = page.locator('button:has-text("Agregar al carrito"), button:has-text("Añadir al carrito")');
  await expect(addToCartBtn).toBeVisible({ timeout: 5000 });
  await addToCartBtn.click();

  await page.waitForTimeout(500);
}

module.exports = {
  loginAs,
  logout,
  addProductToCart,
};
