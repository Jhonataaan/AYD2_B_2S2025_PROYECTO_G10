import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePaymentTables1789003800000 implements MigrationInterface {
  public readonly name = 'CreatePaymentTables1789003800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS "payments";`);

    // Operación de cobro de una orden. Nunca almacena PAN ni CVV: "payment_token"
    // es solo el alias ficticio de la tarjeta que envía el cliente.
    await queryRunner.query(`
      CREATE TABLE "payments"."payments" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" UUID NOT NULL
          REFERENCES "orders"."orders" ("id") ON DELETE RESTRICT,
        "customer_id" UUID NOT NULL
          REFERENCES "identity"."users" ("id") ON DELETE RESTRICT,
        "channel" VARCHAR(20) NOT NULL,
        "method" VARCHAR(20) NOT NULL,
        "amount_minor" BIGINT NOT NULL,
        "currency" VARCHAR(3) NOT NULL,
        "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
        "idempotency_key" VARCHAR(128) NOT NULL,
        "request_fingerprint" CHAR(64) NOT NULL,
        "payment_token" VARCHAR(100) NULL,
        "provider_payment_id" VARCHAR(64) NULL,
        "provider_reference" VARCHAR(64) NULL,
        "authorization_code" VARCHAR(32) NULL,
        "failure_code" VARCHAR(80) NULL,
        "refunded_amount_minor" BIGINT NOT NULL DEFAULT 0,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "uq_payments_idempotency_key" UNIQUE ("idempotency_key"),
        CONSTRAINT "chk_payments_channel"
          CHECK ("channel" IN ('WEB', 'CALL_CENTER', 'INTERNAL')),
        CONSTRAINT "chk_payments_method"
          CHECK ("method" IN ('CARD', 'BANK_TRANSFER', 'DIGITAL_WALLET')),
        CONSTRAINT "chk_payments_status"
          CHECK ("status" IN (
            'PENDING', 'APPROVED', 'REJECTED', 'UNKNOWN', 'REFUND_PENDING', 'REFUNDED'
          )),
        CONSTRAINT "chk_payments_amount" CHECK ("amount_minor" > 0),
        CONSTRAINT "chk_payments_refunded_amount"
          CHECK ("refunded_amount_minor" >= 0 AND "refunded_amount_minor" <= "amount_minor")
      );
    `);

    // Un intento por cobro o reembolso. Cada intento tiene su propio id, pero
    // comparte con la operación la llave estable enviada al proveedor.
    await queryRunner.query(`
      CREATE TABLE "payments"."payment_attempts" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "payment_id" UUID NOT NULL
          REFERENCES "payments"."payments" ("id") ON DELETE CASCADE,
        "kind" VARCHAR(10) NOT NULL,
        "attempt_number" INTEGER NOT NULL,
        "operation_key" VARCHAR(128) NOT NULL,
        "provider_idempotency_key" VARCHAR(200) NOT NULL,
        "amount_minor" BIGINT NOT NULL,
        "currency" VARCHAR(3) NOT NULL,
        "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
        "provider_reference" VARCHAR(64) NULL,
        "error_code" VARCHAR(80) NULL,
        "actor_id" UUID NULL,
        "channel" VARCHAR(20) NOT NULL,
        "correlation_id" VARCHAR(128) NOT NULL,
        "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "finished_at" TIMESTAMPTZ NULL,
        CONSTRAINT "uq_payment_attempts_number"
          UNIQUE ("payment_id", "kind", "attempt_number"),
        CONSTRAINT "chk_payment_attempts_kind"
          CHECK ("kind" IN ('CHARGE', 'REFUND')),
        CONSTRAINT "chk_payment_attempts_status"
          CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'UNKNOWN', 'REFUNDED')),
        CONSTRAINT "chk_payment_attempts_number" CHECK ("attempt_number" > 0),
        CONSTRAINT "chk_payment_attempts_amount" CHECK ("amount_minor" > 0)
      );
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_payments_order_active"
        ON "payments"."payments" ("order_id")
        WHERE "status" IN ('PENDING', 'UNKNOWN', 'APPROVED', 'REFUND_PENDING');
      CREATE INDEX "idx_payments_order_created"
        ON "payments"."payments" ("order_id", "created_at" DESC);
      CREATE INDEX "idx_payments_customer_created"
        ON "payments"."payments" ("customer_id", "created_at" DESC);
      CREATE INDEX "idx_payments_status_updated"
        ON "payments"."payments" ("status", "updated_at");
      CREATE INDEX "idx_payment_attempts_payment_started"
        ON "payments"."payment_attempts" ("payment_id", "started_at");
      CREATE INDEX "idx_payment_attempts_operation"
        ON "payments"."payment_attempts" ("kind", "operation_key");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "payments"."payment_attempts";`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "payments"."payments";`);
  }
}
