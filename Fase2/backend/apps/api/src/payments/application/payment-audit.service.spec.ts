import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { PaymentAuditService } from './payment-audit.service.js';

function auditRow(overrides: Record<string, unknown> = {}) {
  return {
    attempt_id: '11111111-1111-4111-8111-111111111111',
    payment_id: '22222222-2222-4222-8222-222222222222',
    order_id: '33333333-3333-4333-8333-333333333333',
    order_number: 'ORD-0001',
    kind: 'CHARGE',
    channel: 'WEB',
    amount_minor: '25000',
    currency: 'GTQ',
    status: 'APPROVED',
    error_code: null,
    provider_reference: 'PK-0001',
    actor_id: null,
    correlation_id: 'corr-1',
    started_at: new Date('2026-09-20T10:00:00.000Z'),
    finished_at: new Date('2026-09-20T10:00:01.000Z'),
    ...overrides,
  };
}

describe('PaymentAuditService', () => {
  let query: ReturnType<typeof vi.fn>;
  let service: PaymentAuditService;

  beforeEach(() => {
    query = vi.fn();
    service = new PaymentAuditService({ query } as unknown as DataSource);
  });

  it('mapea las filas sin exponer más que lo permitido a Finanzas', async () => {
    query.mockResolvedValueOnce([{ total: '1' }]);
    query.mockResolvedValueOnce([auditRow()]);

    const page = await service.query({ page: 1, pageSize: 20 });

    expect(page.items).toEqual([
      {
        attemptId: '11111111-1111-4111-8111-111111111111',
        paymentId: '22222222-2222-4222-8222-222222222222',
        orderId: '33333333-3333-4333-8333-333333333333',
        orderNumber: 'ORD-0001',
        kind: 'CHARGE',
        channel: 'WEB',
        amount: { amountMinor: 25000, currency: 'GTQ' },
        amountFormatted: 'GTQ 250.00',
        result: 'APPROVED',
        errorCode: null,
        reference: 'PK-0001',
        actorId: null,
        correlationId: 'corr-1',
        createdAt: '2026-09-20T10:00:00.000Z',
        finishedAt: '2026-09-20T10:00:01.000Z',
      },
    ]);
    expect(JSON.stringify(page.items)).not.toMatch(/tok_|payment:|refund:/);
  });

  it('un intento aún sin resolver no trae fecha de fin', async () => {
    query.mockResolvedValueOnce([{ total: '1' }]);
    query.mockResolvedValueOnce([
      auditRow({ status: 'UNKNOWN', finished_at: null }),
    ]);

    const page = await service.query({ page: 1, pageSize: 20 });

    expect(page.items[0]).toMatchObject({ result: 'UNKNOWN', finishedAt: null });
  });

  it('aplica todos los filtros como condiciones parametrizadas', async () => {
    query.mockResolvedValueOnce([{ total: '0' }]);
    query.mockResolvedValueOnce([]);

    await service.query({
      page: 1,
      pageSize: 20,
      orderId: 'order-1',
      orderNumber: 'ORD-0001',
      channel: 'WEB',
      kind: 'CHARGE',
      result: 'APPROVED',
      createdFrom: '2026-09-20T00:00:00Z',
      createdBefore: '2026-09-21T00:00:00Z',
    });

    const [countSql, countParams] = query.mock.calls[0];
    expect(countSql).toContain('p."order_id" = $1');
    expect(countSql).toContain('o."order_number" = $2');
    expect(countSql).toContain('a."channel" = $3');
    expect(countSql).toContain('a."kind" = $4');
    expect(countSql).toContain('a."status" = $5');
    expect(countSql).toContain('a."started_at" >= $6');
    expect(countSql).toContain('a."started_at" < $7');
    expect(countParams).toEqual([
      'order-1',
      'ORD-0001',
      'WEB',
      'CHARGE',
      'APPROVED',
      '2026-09-20T00:00:00Z',
      '2026-09-21T00:00:00Z',
    ]);

    const [selectSql, selectParams] = query.mock.calls[1];
    expect(selectSql).toContain('LIMIT $8 OFFSET $9');
    expect(selectParams).toEqual([...countParams, 20, 0]);
  });

  it('sin filtros no agrega condiciones más allá de 1 = 1', async () => {
    query.mockResolvedValueOnce([{ total: '0' }]);
    query.mockResolvedValueOnce([]);

    await service.query({ page: 1, pageSize: 20 });

    expect(query.mock.calls[0][1]).toEqual([]);
  });

  it('calcula la paginación y detecta cuando se alcanza el límite de desplazamiento', async () => {
    query.mockResolvedValueOnce([{ total: '250000' }]);
    query.mockResolvedValueOnce([]);

    const page = await service.query({ page: 1, pageSize: 20 });

    expect(page.totalItems).toBe(250000);
    expect(page.pageLimitReached).toBe(true);
    expect(page.totalPages).toBeLessThan(Math.ceil(250000 / 20));
  });

  it('no consulta filas cuando el desplazamiento excede el límite permitido', async () => {
    query.mockResolvedValueOnce([{ total: '250000' }]);

    const page = await service.query({ page: 6000, pageSize: 20 });

    expect(query).toHaveBeenCalledTimes(1);
    expect(page.items).toEqual([]);
  });
});
