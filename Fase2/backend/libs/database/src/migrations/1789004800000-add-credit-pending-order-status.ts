import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCreditPendingOrderStatus1789004800000
  implements MigrationInterface
{
  name = 'AddCreditPendingOrderStatus1789004800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        chk_name text;
      BEGIN
        -- Buscar el nombre de la restricción check sobre status en orders.orders
        SELECT conname INTO chk_name
        FROM pg_constraint
        WHERE conrelid = 'orders.orders'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%status%IN%';

        IF chk_name IS NOT NULL THEN
          EXECUTE format('ALTER TABLE "orders"."orders" DROP CONSTRAINT %I', chk_name);
        END IF;

        ALTER TABLE "orders"."orders" ADD CONSTRAINT "chk_orders_status_valid" CHECK ("status" IN (
          'PENDING_PAYMENT',
          'CREDIT_PENDING',
          'PAYMENT_UNKNOWN',
          'PAID',
          'PENDING_FISCAL',
          'CONFIRMED',
          'PREPARING',
          'IN_TRANSIT',
          'DELIVERED',
          'CANCELED',
          'REFUNDED'
        ));
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "orders"."orders" DROP CONSTRAINT IF EXISTS "chk_orders_status_valid";
      ALTER TABLE "orders"."orders" ADD CONSTRAINT "chk_orders_status_valid" CHECK ("status" IN (
        'PENDING_PAYMENT',
        'PAYMENT_UNKNOWN',
        'PAID',
        'PENDING_FISCAL',
        'CONFIRMED',
        'PREPARING',
        'IN_TRANSIT',
        'DELIVERED',
        'CANCELED',
        'REFUNDED'
      ));
    `);
  }
}
