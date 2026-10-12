import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCreditTables1789005000000 implements MigrationInterface {
  public readonly name = 'CreateCreditTables1789005000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS "credit";`);

    // Solicitud de crédito propio de una orden. Guarda solo la decisión y el
    // resultado de cada regla, nunca el historial crudo del cliente.
    await queryRunner.query(`
      CREATE TABLE "credit"."credit_applications" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" UUID NOT NULL
          REFERENCES "orders"."orders" ("id") ON DELETE RESTRICT,
        "customer_id" UUID NOT NULL
          REFERENCES "identity"."users" ("id") ON DELETE RESTRICT,
        "amount_minor" BIGINT NOT NULL,
        "currency" VARCHAR(3) NOT NULL,
        "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING_EVALUATION',
        "idempotency_key" VARCHAR(128) NOT NULL,
        "request_fingerprint" CHAR(64) NOT NULL,
        "correlation_id" VARCHAR(128) NOT NULL,
        "policy_version" VARCHAR(40) NULL,
        "public_reason_codes" JSONB NOT NULL DEFAULT '[]'::jsonb,
        "decision_checks" JSONB NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "decided_at" TIMESTAMPTZ NULL,
        "due_at" TIMESTAMPTZ NULL,
        CONSTRAINT "uq_credit_applications_order" UNIQUE ("order_id"),
        CONSTRAINT "uq_credit_applications_idempotency_key"
          UNIQUE ("idempotency_key"),
        CONSTRAINT "chk_credit_applications_status"
          CHECK ("status" IN ('PENDING_EVALUATION', 'APPROVED', 'REJECTED')),
        CONSTRAINT "chk_credit_applications_amount" CHECK ("amount_minor" > 0),
        -- Una solicitud pendiente no tiene decisión; una terminal siempre la tiene.
        CONSTRAINT "chk_credit_applications_decision"
          CHECK (
            ("status" = 'PENDING_EVALUATION' AND "decided_at" IS NULL)
            OR ("status" IN ('APPROVED', 'REJECTED')
                AND "decided_at" IS NOT NULL
                AND "policy_version" IS NOT NULL)
          ),
        -- El vencimiento a 30 días solo existe cuando el crédito fue aprobado.
        CONSTRAINT "chk_credit_applications_due"
          CHECK (("status" = 'APPROVED') = ("due_at" IS NOT NULL))
      );
    `);

    // Compromiso de pago de un crédito aprobado: uno por solicitud, así un
    // reintento o un doble clic nunca duplica la obligación.
    await queryRunner.query(`
      CREATE TABLE "credit"."credit_obligations" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "application_id" UUID NOT NULL
          REFERENCES "credit"."credit_applications" ("id") ON DELETE RESTRICT,
        "order_id" UUID NOT NULL
          REFERENCES "orders"."orders" ("id") ON DELETE RESTRICT,
        "customer_id" UUID NOT NULL
          REFERENCES "identity"."users" ("id") ON DELETE RESTRICT,
        "amount_minor" BIGINT NOT NULL,
        "currency" VARCHAR(3) NOT NULL,
        "status" VARCHAR(20) NOT NULL DEFAULT 'OPEN',
        "due_at" TIMESTAMPTZ NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "uq_credit_obligations_application" UNIQUE ("application_id"),
        CONSTRAINT "uq_credit_obligations_order" UNIQUE ("order_id"),
        CONSTRAINT "chk_credit_obligations_status" CHECK ("status" IN ('OPEN')),
        CONSTRAINT "chk_credit_obligations_amount" CHECK ("amount_minor" > 0)
      );
    `);

    // Una decisión terminal no se puede modificar: protege la evidencia aun
    // si un proceso intenta reescribirla fuera de la capa de aplicación.
    await queryRunner.query(`
      CREATE FUNCTION "credit"."forbid_terminal_application_update"()
      RETURNS TRIGGER AS $$
      BEGIN
        IF OLD."status" IN ('APPROVED', 'REJECTED') THEN
          RAISE EXCEPTION 'credit application % is in a terminal state', OLD."id"
            USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await queryRunner.query(`
      CREATE TRIGGER "trg_credit_applications_terminal"
        BEFORE UPDATE ON "credit"."credit_applications"
        FOR EACH ROW
        EXECUTE FUNCTION "credit"."forbid_terminal_application_update"();
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_credit_applications_customer_created"
        ON "credit"."credit_applications" ("customer_id", "created_at" DESC);
      CREATE INDEX "idx_credit_applications_pending"
        ON "credit"."credit_applications" ("created_at")
        WHERE "status" = 'PENDING_EVALUATION';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "credit"."credit_obligations";`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "credit"."credit_applications";`,
    );
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS "credit"."forbid_terminal_application_update"();`,
    );
  }
}
