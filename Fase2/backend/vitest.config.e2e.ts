import { configDefaults, defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Esta suite administra simuladores descartables propios. Se excluye del
    // lote general para evitar que reinicie escenarios usados por otras suites.
    exclude:
      process.env.RUN_CREDIT_NOTIFICATIONS_E2E === 'true'
        ? configDefaults.exclude
        : [
            ...configDefaults.exclude,
            '**/credit-notifications*.e2e-spec.ts',
          ],
    // Las suites de PostgreSQL comparten la misma base descartable y aplican
    // migraciones: se ejecutan una a una para evitar carreras.
    fileParallelism: false,
  },
});
