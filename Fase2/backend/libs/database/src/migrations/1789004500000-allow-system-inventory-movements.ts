import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Movimientos de inventario iniciados por un proceso del sistema (p. ej. el
 * OUTBOUND que genera el worker de despacho al emitir la guía), que no tienen
 * un usuario humano detrás. Cada movimiento sigue siendo atribuible: o bien
 * a un usuario (`actor_user_id`) o bien a un actor de sistema con nombre
 * (`actor_system`, p. ej. 'worker:shipment-dispatch'), nunca a ninguno.
 */
export class AllowSystemInventoryMovements1789004500000
  implements MigrationInterface
{
  name = 'AllowSystemInventoryMovements1789004500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "inventory"."inventory_movements"
        ALTER COLUMN "actor_user_id" DROP NOT NULL,
        ADD COLUMN IF NOT EXISTS "actor_system" VARCHAR(64) NULL;

      ALTER TABLE "inventory"."inventory_movements"
        ADD CONSTRAINT "chk_inventory_movements_actor"
        CHECK ("actor_user_id" IS NOT NULL OR "actor_system" IS NOT NULL);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Falla a propósito si ya existen movimientos de sistema: revertir no
    // debe borrar historial de auditoría en silencio.
    await queryRunner.query(`
      ALTER TABLE "inventory"."inventory_movements"
        DROP CONSTRAINT IF EXISTS "chk_inventory_movements_actor";

      ALTER TABLE "inventory"."inventory_movements"
        ALTER COLUMN "actor_user_id" SET NOT NULL,
        DROP COLUMN IF EXISTS "actor_system";
    `);
  }
}
