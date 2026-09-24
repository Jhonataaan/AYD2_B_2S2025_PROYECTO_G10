import type { DataSource } from 'typeorm';
import { scanText, type PciFinding } from './pan-cvv-scanner.js';

interface TableRef {
  schema: string;
  table: string;
}

/**
 * Recorre las tablas de los esquemas indicados y escanea cada fila serializada
 * como JSON en busca de PAN/CVV. Pensado para correr en la suite de seguridad
 * contra la base descartable de pruebas, no contra una base grande en producción.
 */
export async function scanDatabaseForCardData(
  dataSource: DataSource,
  schemas: readonly string[],
): Promise<PciFinding[]> {
  const tables = await listTables(dataSource, schemas);
  const findings: PciFinding[] = [];

  for (const { schema, table } of tables) {
    const rows: Array<{ row: string }> = await dataSource.query(
      `SELECT to_jsonb(t)::text AS "row" FROM "${schema}"."${table}" t`,
    );
    const source = `${schema}.${table}`;
    for (const { row } of rows) {
      findings.push(...scanText(row, source));
    }
  }

  return findings;
}

async function listTables(
  dataSource: DataSource,
  schemas: readonly string[],
): Promise<TableRef[]> {
  const rows: Array<{ schema: string; table: string }> = await dataSource.query(
    `SELECT table_schema AS "schema", table_name AS "table"
       FROM information_schema.tables
      WHERE table_schema = ANY($1) AND table_type = 'BASE TABLE'`,
    [schemas],
  );
  return rows.map((row) => ({ schema: row.schema, table: row.table }));
}
