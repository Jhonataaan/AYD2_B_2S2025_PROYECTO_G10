import type { MigrationInterface, QueryRunner } from 'typeorm';

export class NotifyNotificationHistoryChanges1789005100000 implements MigrationInterface {
  readonly name = 'NotifyNotificationHistoryChanges1789005100000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // El trigger forma parte de la escritura original: PostgreSQL avisa solo tras COMMIT.
    await queryRunner.query(`
      CREATE FUNCTION "notifications"."signal_history_change"()
      RETURNS TRIGGER AS $$
      BEGIN
        PERFORM pg_notify('sgo_notification_history_changed', NEW."id"::text);
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await queryRunner.query(`
      CREATE TRIGGER "trg_notification_history_insert_signal"
      AFTER INSERT ON "notifications"."notification_history"
      FOR EACH ROW EXECUTE FUNCTION "notifications"."signal_history_change"();
    `);
    await queryRunner.query(`
      CREATE TRIGGER "trg_notification_history_update_signal"
      AFTER UPDATE ON "notifications"."notification_history"
      FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
      EXECUTE FUNCTION "notifications"."signal_history_change"();
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_notification_history_insert_signal" ON "notifications"."notification_history";`,
    );
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_notification_history_update_signal" ON "notifications"."notification_history";`,
    );
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS "notifications"."signal_history_change"();`,
    );
  }
}
