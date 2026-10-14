// @ts-check
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  /* Timeout por prueba de 60s para soportar llamadas con Docker, workers y BD */
  timeout: 60000,
  /* Ejecución en paralelo */
  fullyParallel: false,
  /* Fallar en CI si se dejó test.only accidentalmente */
  forbidOnly: !!process.env.CI,
  /* Reintentos */
  retries: process.env.CI ? 2 : 0,
  /* Hilos de trabajo */
  workers: 1,
  /* Reportador HTML */
  reporter: [['html', { outputFolder: 'playwright-report', open: 'never' }], ['list']],
  
  use: {
    /* URL base del frontend Next.js (se puede configurar mediante la variable BASE_URL) */
    baseURL: process.env.BASE_URL || 'http://localhost:8080',

    /* Trazas y Captura de pantallas en caso de fallo */
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  /* Proyectos por navegador */
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
