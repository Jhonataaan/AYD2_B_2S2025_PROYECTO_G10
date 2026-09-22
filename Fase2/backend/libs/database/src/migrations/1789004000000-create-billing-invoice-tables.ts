import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBillingInvoiceTables1789004000000 implements MigrationInterface {
    public readonly name = 'CreateBillingInvoiceTables1789004000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS "billing";`);

        await queryRunner.query(`
        CREATE TABLE "billing"."invoices" (
            "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            "order_id" UUID NOT NULL REFERENCES "orders"."orders" ("id") ON DELETE RESTRICT,
            "customer_id" UUID NOT NULL REFERENCES "identity"."users" ("id") ON DELETE RESTRICT,
            "tax_id" VARCHAR(20) NOT NULL DEFAULT 'CF',
            "customer_name" VARCHAR(255) NOT NULL DEFAULT 'CONSUMIDOR FINAL',
            "series" VARCHAR(32) NULL,
            "document_number" VARCHAR(32) NULL,
            "authorization_number" VARCHAR(64) NULL,
            "xml" TEXT NULL,
            "hash" VARCHAR(64) NULL,
            "idempotency_key" VARCHAR(128) NOT NULL,
            "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
            "total_amount" NUMERIC(12,2) NOT NULL CHECK ("total_amount" >= 0),
            "currency" VARCHAR(3) NOT NULL DEFAULT 'GTQ',
            "rejection_reason" TEXT NULL,
            "raw_response" JSONB NULL,
            "attempts" INT NOT NULL DEFAULT 0,
            "certified_at" TIMESTAMPTZ NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT "uq_invoices_order_id" UNIQUE ("order_id"),
            CONSTRAINT "uq_invoices_idempotency_key" UNIQUE ("idempotency_key"),
            CONSTRAINT "chk_invoices_status" CHECK ("status" IN (
            'PENDING', 'SENT', 'CERTIFIED', 'REJECTED'
            ))
        );

        CREATE INDEX "idx_invoices_status" ON "billing"."invoices" ("status");
        CREATE INDEX "idx_invoices_customer_id" ON "billing"."invoices" ("customer_id");
        CREATE INDEX "idx_invoices_created_at" ON "billing"."invoices" ("created_at");
        `);

        // Tabla de auditoria / bitacora de intentos de facturacion
        await queryRunner.query(`
        CREATE TABLE "billing"."invoice_attempts" (
            "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            "invoice_id" UUID NOT NULL REFERENCES "billing"."invoices" ("id") ON DELETE CASCADE,
            "attempt_number" INT NOT NULL,
            "status" VARCHAR(20) NOT NULL,
            "request_payload" JSONB NULL,
            "response_payload" JSONB NULL,
            "error_message" TEXT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE INDEX "idx_invoice_attempts_invoice_id" ON "billing"."invoice_attempts" ("invoice_id");
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "billing"."invoice_attempts";`);
        await queryRunner.query(`DROP TABLE IF EXISTS "billing"."invoices";`);
    }
}