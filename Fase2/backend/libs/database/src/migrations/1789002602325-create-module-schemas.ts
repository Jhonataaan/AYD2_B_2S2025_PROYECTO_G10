import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateModuleSchemas1789002602325 implements MigrationInterface {
  name = 'CreateModuleSchemas1789002602325';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const schema of MODULE_SCHEMAS) {
      await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const schema of [...MODULE_SCHEMAS].reverse()) {
      await queryRunner.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    }
  }
}

const MODULE_SCHEMAS = [
  'identity',
  'catalog',
  'cart',
  'inventory',
  'orders',
  'payments',
  'billing',
  'logistics',
  'integration',
  'audit',
  'platform',
] as const;
