import { extractReturnedRows } from './postgres-query-result.js';

describe('extractReturnedRows', () => {
  it('returns rows directly for SELECT and INSERT results', () => {
    const rows = [{ id: 'job-123' }];

    expect(extractReturnedRows(rows)).toBe(rows);
  });

  it('unwraps TypeORM PostgreSQL UPDATE and DELETE results', () => {
    const rows = [{ id: 'job-123' }];

    expect(extractReturnedRows([rows, 1])).toBe(rows);
  });

  it('unwraps an empty UPDATE result without treating the affected count as a row', () => {
    expect(extractReturnedRows([[], 0])).toEqual([]);
  });

  it('rejects malformed query results', () => {
    expect(() => extractReturnedRows(null)).toThrow(
      'Expected PostgreSQL query rows from TypeORM.',
    );
  });
});
