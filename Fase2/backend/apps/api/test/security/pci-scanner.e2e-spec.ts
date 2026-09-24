import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseOptions } from '@sgo/database';
import {
  scanDatabaseForCardData,
  scanText,
} from '@sgo/security';

/**
 * SGO2-22 — Escáner PCI: primero prueba que el escáner efectivamente detecta
 * un PAN/CVV sembrado a propósito (canario), y luego confirma que los
 * esquemas reales de pagos/Outbox, ya poblados por el resto de la suite e2e,
 * no contienen ningún dato de tarjeta.
 */
const securityDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' ? describe : describe.skip;

securityDescribe('Escáner PCI de PAN/CVV', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    if (
      process.env.DB_HOST !== 'postgres-outbox-test' ||
      process.env.DB_NAME !== 'sgo_outbox_test' ||
      process.env.DB_USER !== 'sgo_test'
    ) {
      throw new Error(
        'Se rechaza el escáner PCI sin la base dedicada postgres-outbox-test.',
      );
    }

    dataSource = new DataSource({
      ...createDatabaseOptions({
        ...process.env,
        DATABASE_URL: undefined,
        DB_HOST: 'postgres-outbox-test',
        DB_PORT: '5432',
        DB_USER: 'sgo_test',
        DB_PASSWORD: 'outbox_test_only',
        DB_NAME: 'sgo_outbox_test',
        DB_SSL: 'false',
      }),
      entities: [],
    });
    await dataSource.initialize();
    await dataSource.runMigrations({ transaction: 'all' });
  }, 60_000);

  afterAll(async () => {
    await dataSource.query(`DROP SCHEMA IF EXISTS "pci_scanner_canary" CASCADE`);
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  it('el escáner detecta un PAN y un CVV sembrados a propósito en un fixture', async () => {
    // Esquema y tabla desechables, ajenos al dominio, creados solo para
    // probar el escáner de forma aislada (sin mezclar con `public`, donde
    // vive la tabla de control de migraciones).
    await dataSource.query(`CREATE SCHEMA IF NOT EXISTS "pci_scanner_canary"`);
    await dataSource.query(
      `CREATE TABLE "pci_scanner_canary"."fixture" (
         "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
         "note" TEXT NOT NULL
       )`,
    );
    await dataSource.query(
      `INSERT INTO "pci_scanner_canary"."fixture" ("note") VALUES ($1)`,
      ['tarjeta 4111111111111111, cvv 123'],
    );

    const findings = await scanDatabaseForCardData(dataSource, [
      'pci_scanner_canary',
    ]);

    expect(findings.some((f) => f.kind === 'PAN_LIKE')).toBe(true);
    expect(findings.some((f) => f.kind === 'CVV_MENTION')).toBe(true);
    expect(
      findings.every((f) => f.source === 'pci_scanner_canary.fixture'),
    ).toBe(true);
    // El hallazgo nunca repite el dato completo.
    expect(JSON.stringify(findings)).not.toContain('4111111111111111');

    await dataSource.query(`DROP SCHEMA "pci_scanner_canary" CASCADE`);
  });

  it('los esquemas de pagos y de la cola de contingencia no contienen PAN ni CVV', async () => {
    const findings = await scanDatabaseForCardData(dataSource, [
      'payments',
      'integration',
    ]);

    expect(findings).toEqual([]);
  }, 30_000);

  it('el esquema de identidad no contiene PAN ni CVV', async () => {
    const findings = await scanDatabaseForCardData(dataSource, ['identity']);

    expect(findings).toEqual([]);
  }, 30_000);

  it('mensajes de log típicos del dominio de pagos no exponen datos de tarjeta', () => {
    // Trazas sintéticas: la forma real de los mensajes que ya emite el código
    // (PaymentsService, PaymentReconciliationService), nunca con PAN/CVV. Se
    // usan UUIDs fijos (no aleatorios) para que la prueba sea determinista.
    const fixedId = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
    const syntheticLogLines = [
      `Cobro ${fixedId} sin resultado definitivo de la pasarela (PROVIDER_TIMEOUT).`,
      `Reembolso del pago ${fixedId} no confirmado por la pasarela (PROVIDER_REJECTED_REQUEST).`,
      `Cobro ${fixedId} no conciliado (PROVIDER_INVALID_RESPONSE).`,
      'PostgreSQL Outbox worker polling has started.',
    ];

    for (const line of syntheticLogLines) {
      expect(scanText(line, 'log-sintetico')).toEqual([]);
    }
  });
});
