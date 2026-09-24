import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Las suites de PostgreSQL comparten la misma base descartable y aplican
    // migraciones: se ejecutan una a una para evitar carreras.
    fileParallelism: false,
  },
});
