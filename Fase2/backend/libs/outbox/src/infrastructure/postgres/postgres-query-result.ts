/**
 * El driver PostgreSQL de TypeORM devuelve UPDATE/DELETE como [filas, rowCount],
 * mientras SELECT/INSERT devuelven directamente las filas. Normaliza ambos
 * formatos antes de consumir filas retornadas.
 */
export function extractReturnedRows<Row>(result: unknown): Row[] {
  if (!Array.isArray(result)) {
    throw new Error('Expected PostgreSQL query rows from TypeORM.');
  }

  const [rows, rowCount] = result;
  if (
    result.length === 2 &&
    Array.isArray(rows) &&
    typeof rowCount === 'number'
  ) {
    return rows as Row[];
  }

  return result as Row[];
}
