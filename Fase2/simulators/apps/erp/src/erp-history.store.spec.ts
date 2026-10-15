import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import {
  ErpHistoryConflictError,
  ErpHistoryStore,
  ErpSaleNotFoundError,
} from './erp-history.store.js';

const sale = {
  customerId: 'customer-1', orderId: 'order-1',
  idempotencyKey: 'erp-sale:order-1:customer-1', amountMinor: 25000,
  currency: 'GTQ', occurredAt: '2026-10-13T10:00:00.000Z',
};
const payment = {
  customerId: 'customer-1', orderId: 'order-1',
  idempotencyKey: 'erp-payment:order-1:customer-1',
  paidAt: '2026-10-13T10:05:00.000Z',
};

function storeWithResponses(...responses: Array<{ rowCount: number; rows: unknown[] }>) {
  const query = vi.fn();
  for (const response of responses) query.mockResolvedValueOnce(response);
  return { store: new ErpHistoryStore({ query } as unknown as Pool), query };
}

describe('ErpHistoryStore', () => {
  it('registra una venta una vez y reconoce la repetición equivalente', async () => {
    const { store, query } = storeWithResponses(
      { rowCount: 1, rows: [{ order_id: sale.orderId }] },
      { rowCount: 0, rows: [] },
      { rowCount: 1, rows: [{
        order_id: sale.orderId, customer_id: sale.customerId,
        idempotency_key: sale.idempotencyKey, amount_minor: '25000',
        currency: sale.currency, occurred_at: new Date(sale.occurredAt),
      }] },
    );
    await expect(store.recordSale(sale)).resolves.toEqual({ duplicate: false });
    await expect(store.recordSale(sale)).resolves.toEqual({ duplicate: true });
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[0][1]).toEqual([
      sale.orderId, sale.customerId, sale.idempotencyKey,
      sale.amountMinor, sale.currency, sale.occurredAt,
    ]);
  });

  it('rechaza reutilizar una orden con datos distintos', async () => {
    const { store } = storeWithResponses(
      { rowCount: 0, rows: [] },
      { rowCount: 1, rows: [{ ...sale, order_id: sale.orderId,
        customer_id: sale.customerId, idempotency_key: sale.idempotencyKey,
        amount_minor: '15000', occurred_at: new Date(sale.occurredAt) }] },
    );
    await expect(store.recordSale(sale)).rejects.toBeInstanceOf(ErpHistoryConflictError);
  });

  it('no registra un pago si falta la venta y reconoce un pago repetido', async () => {
    const missing = storeWithResponses({ rowCount: 0, rows: [] }, { rowCount: 0, rows: [] });
    await expect(missing.store.recordPayment(payment)).rejects.toBeInstanceOf(ErpSaleNotFoundError);

    const { store } = storeWithResponses(
      { rowCount: 1, rows: [{ order_id: payment.orderId }] },
      { rowCount: 0, rows: [] },
      { rowCount: 1, rows: [{ order_id: payment.orderId, customer_id: payment.customerId,
        idempotency_key: payment.idempotencyKey, paid_at: new Date(payment.paidAt) }] },
    );
    await expect(store.recordPayment(payment)).resolves.toEqual({ duplicate: false });
    await expect(store.recordPayment(payment)).resolves.toEqual({ duplicate: true });
  });

  it('calcula el historial desde las ventas y pagos persistidos', async () => {
    const { store, query } = storeWithResponses({ rowCount: 1, rows: [{
      order_count: '2', total_amount_minor: '50000', currency: 'GTQ',
      currencies: '1', paid_count: '2', overdue_unpaid_count: '0',
      period_from: new Date('2026-10-13T10:00:00.000Z'),
      period_to: new Date('2026-10-13T10:05:00.000Z'),
    }] });
    await expect(store.getHistory('customer-1', 30)).resolves.toEqual({
      orderCount: 2, totalAmountMinor: 50000, currency: 'GTQ', paidCount: 2, overdueUnpaidCount: 0,
      periodFrom: '2026-10-13T10:00:00.000Z', periodTo: '2026-10-13T10:05:00.000Z',
    });
    // El plazo viaja como parámetro (make_interval), nunca concatenado al SQL.
    expect(query.mock.calls[0][1]).toEqual(['customer-1', 30]);
    expect(query.mock.calls[0][0]).toContain('make_interval(days => $2::int)');
  });
});
