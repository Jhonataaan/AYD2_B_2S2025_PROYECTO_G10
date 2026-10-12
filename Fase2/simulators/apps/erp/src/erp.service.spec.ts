import { describe, expect, it } from 'vitest';
import { ErpService } from './erp.service.js';

const sale = {
  orderId: 'order-1',
  amountMinor: 25000,
  currency: 'GTQ',
  occurredAt: '2026-10-11T12:00:00.000Z',
};

describe('ErpService - registro idempotente de ventas', () => {
  it('registra una venta una sola vez aunque el worker repita la entrega', async () => {
    const service = new ErpService();
    const key = 'erp-sale:order-1:customer-new';

    await expect(
      service.recordCustomerSale('customer-new', sale, key),
    ).resolves.toEqual({
      customerId: 'customer-new',
      orderId: 'order-1',
      duplicate: false,
    });
    await expect(
      service.recordCustomerSale('customer-new', sale, key),
    ).resolves.toEqual({
      customerId: 'customer-new',
      orderId: 'order-1',
      duplicate: true,
    });

    const history = await service.getCustomerCreditHistory('customer-new');
    expect(history.purchases).toEqual({
      orderCount: 1,
      totalAmount: { amountMinor: 25000, currency: 'GTQ' },
    });
    expect(history.payments).toMatchObject({
      dueCount: 0,
      paidOnTimeCount: 0,
    });
  });

  it('falla primero y permite que el Outbox entregue después', async () => {
    const service = new ErpService();
    service.setScenario('FAIL_FIRST_N', 1);
    const key = 'erp-sale:order-1:customer-retry';

    await expect(
      service.recordCustomerSale('customer-retry', sale, key),
    ).rejects.toThrow('Simulated ERP failure');
    await expect(
      service.recordCustomerSale('customer-retry', sale, key),
    ).resolves.toMatchObject({ duplicate: false });
  });

  it('rechaza claves que no corresponden al pedido y cliente', async () => {
    const service = new ErpService();

    await expect(
      service.recordCustomerSale('customer-new', sale, 'wrong-key'),
    ).rejects.toThrow('Idempotency-Key no corresponde');
  });
});
