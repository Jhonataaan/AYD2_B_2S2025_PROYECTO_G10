import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseOptions } from '@sgo/database';
import { ErpCreditHistoryHttpAdapter } from '../../../libs/erp-credit-history/src/erp-credit-history-http.adapter.js';
import type { OperationContext } from '../../../libs/contracts/src/common/operation-context.js';

const isIntegrationEnabled =
    process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' ||
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.DB_HOST);

const creditIntegrationDescribe = isIntegrationEnabled ? describe : describe.skip;

creditIntegrationDescribe('Validacion de integracion: ERP-Core, Decision y PostgreSQL (SGO3-10)', () => {
    let dataSource: DataSource;
    let erpAdapter: ErpCreditHistoryHttpAdapter;

    const mockContext: OperationContext = {
        correlationId: 'test-credit-int-correlation',
    };

    beforeAll(async () => {
        const dbOptions = createDatabaseOptions();
        dataSource = new DataSource(dbOptions);
        await dataSource.initialize();
        await dataSource.runMigrations({ transaction: 'all' });

        erpAdapter = new ErpCreditHistoryHttpAdapter();
    }, 60_000);

    afterAll(async () => {
        if (dataSource?.isInitialized) {
        await dataSource.destroy();
        }
    });

    it('INT-01: Historial ERP valido llega normalizado y permite persistir decision', async () => {
        const customerId = 'customer-fixture-001';
        const result = await erpAdapter.fetchCreditHistory(customerId, mockContext);

        expect(result).not.toBeNull();
        expect(result?.customerId).toBe(customerId);
        expect(result?.hasHistory).toBe(true);
        expect(result?.purchases).toBeDefined();
        expect(result?.purchases?.totalAmount.currency).toBe('GTQ');

        const testAggregateId = randomUUID();
        const deduplicationKey = `credit-decision-${testAggregateId}`;

        const insertResult = await dataSource.query(
        `INSERT INTO "integration"."outbox_jobs" (
            "job_type", "aggregate_type", "aggregate_id", "payload_version",
            "payload", "deduplication_key", "status", "attempt_count", "attempts_in_cycle"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING "id"`,
        [
            'credit.evaluation.v1',
            'CREDIT_APPLICATION',
            testAggregateId,
            1,
            JSON.stringify({ status: 'ELIGIBLE', score: 750, customerId }),
            deduplicationKey,
            'PENDING',
            0,
            0,
        ],
        );

        expect(insertResult).toHaveLength(1);
        const createdId = insertResult[0].id;

        const saved = await dataSource.query(
        `SELECT "id", "job_type", "status" FROM "integration"."outbox_jobs" WHERE "id" = $1`,
        [createdId],
        );
        expect(saved).toHaveLength(1);
        expect(saved[0].job_type).toBe('credit.evaluation.v1');

        await dataSource.query(`DELETE FROM "integration"."outbox_jobs" WHERE "id" = $1`, [createdId]);
    });

    it('INT-02: Cliente sin historial en ERP devuelve neutralidad y no falla', async () => {
        const customerId = 'customer-fixture-no-history';
        const result = await erpAdapter.fetchCreditHistory(customerId, mockContext);

        expect(result).not.toBeNull();
        expect(result?.customerId).toBe(customerId);
        expect(result?.hasHistory).toBe(false);
        expect(result?.purchases).toBeUndefined();
    });

    it('INT-03: Falla HTTP 500 en ERP se detecta y no retiene transaccion en PostgreSQL', async () => {
        const customerId = 'customer-fixture-500';

        await expect(
        erpAdapter.fetchCreditHistory(customerId, mockContext),
        ).rejects.toThrow();

        const ping = await dataSource.query(`SELECT 1 as alive`);
        expect(ping[0].alive).toBe(1);
    });

    it('INT-04: Transaccionalidad Outbox - Rollback no deja registros huerfanos', async () => {
        const queryRunner = dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();

        const orphanAggregateId = randomUUID();
        const orphanDeduplicationKey = `credit-orphan-${orphanAggregateId}`;

        try {
        await queryRunner.query(
            `INSERT INTO "integration"."outbox_jobs" (
            "job_type", "aggregate_type", "aggregate_id", "payload_version",
            "payload", "deduplication_key", "status", "attempt_count", "attempts_in_cycle"
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [
            'credit.evaluation.v1',
            'CREDIT_APPLICATION',
            orphanAggregateId,
            1,
            JSON.stringify({ status: 'ROLLBACK_TEST' }),
            orphanDeduplicationKey,
            'PENDING',
            0,
            0,
            ],
        );

        throw new Error('Forced transaction rollback');
        } catch {
        await queryRunner.rollbackTransaction();
        } finally {
        await queryRunner.release();
        }

        const verify = await dataSource.query(
        `SELECT "id" FROM "integration"."outbox_jobs" WHERE "deduplication_key" = $1`,
        [orphanDeduplicationKey],
        );
        expect(verify).toHaveLength(0);
    });

    it('INT-05: Concurrencia - Misma clave idempotente produce una sola operacion', async () => {
        const sharedDeduplicationKey = `credit-concurrent-${randomUUID()}`;

        const insertJob = () =>
        dataSource.query(
            `INSERT INTO "integration"."outbox_jobs" (
            "job_type", "aggregate_type", "aggregate_id", "payload_version",
            "payload", "deduplication_key", "status", "attempt_count", "attempts_in_cycle"
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [
            'credit.evaluation.v1',
            'CREDIT_APPLICATION',
            randomUUID(),
            1,
            JSON.stringify({ status: 'CONCURRENCY_TEST' }),
            sharedDeduplicationKey,
            'PENDING',
            0,
            0,
            ],
        );

        const results = await Promise.allSettled([insertJob(), insertJob()]);

        const fulfilled = results.filter((r) => r.status === 'fulfilled');
        const rejected = results.filter((r) => r.status === 'rejected');

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);

        await dataSource.query(
        `DELETE FROM "integration"."outbox_jobs" WHERE "deduplication_key" = $1`,
        [sharedDeduplicationKey],
        );
    });

    it('Regresion: El simulador ERP conserva operativas las rutas de salud previas', async () => {
        const erpUrl = process.env.ERP_BASE_URL || 'http://erp:3000';
        const response = await fetch(`${erpUrl}/health/ready`);

        expect(response.ok).toBe(true);
        const body = (await response.json()) as any;
        expect(body.service).toBe('erp-core-simulator');
    });
});