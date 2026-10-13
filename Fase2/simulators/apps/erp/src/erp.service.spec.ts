import { describe, expect, it } from 'vitest';
import { ErpService } from './erp.service.js';
import {
  ErpHistoryConflictError, ErpHistoryStore, ErpSaleNotFoundError,
  type ErpPaymentEntry, type ErpSaleEntry,
} from './erp-history.store.js';

const sale = { orderId: 'order-1', amountMinor: 25000, currency: 'GTQ', occurredAt: '2026-10-11T12:00:00.000Z' };
const payment = { orderId: 'order-1', paidAt: '2026-10-11T12:05:00.000Z' };

function serviceWithStore(): ErpService {
  const sales = new Map<string, ErpSaleEntry>();
  const payments = new Map<string, ErpPaymentEntry>();
  const store = {
    async ping() {},
    async saleAlreadyRecorded(entry: ErpSaleEntry) {
      const previous = sales.get(entry.orderId);
      if (!previous) return false;
      if (JSON.stringify(previous) !== JSON.stringify(entry)) throw new ErpHistoryConflictError('Venta diferente');
      return true;
    },
    async recordSale(entry: ErpSaleEntry) {
      const previous = sales.get(entry.orderId);
      if (previous) {
        if (JSON.stringify(previous) !== JSON.stringify(entry)) throw new ErpHistoryConflictError('Venta diferente');
        return { duplicate: true };
      }
      sales.set(entry.orderId, entry);
      return { duplicate: false };
    },
    async recordPayment(entry: ErpPaymentEntry) {
      if (!sales.has(entry.orderId)) throw new ErpSaleNotFoundError('Venta no registrada');
      const previous = payments.get(entry.orderId);
      if (previous) {
        if (JSON.stringify(previous) !== JSON.stringify(entry)) throw new ErpHistoryConflictError('Pago diferente');
        return { duplicate: true };
      }
      payments.set(entry.orderId, entry);
      return { duplicate: false };
    },
    async getHistory(customerId: string) {
      const items = [...sales.values()].filter((entry) => entry.customerId === customerId);
      if (!items.length) return null;
      const paid = items.filter((entry) => payments.has(entry.orderId));
      return {
        orderCount: items.length,
        totalAmountMinor: items.reduce((sum, entry) => sum + entry.amountMinor, 0),
        currency: items[0].currency,
        paidCount: paid.length,
        periodFrom: items[0].occurredAt,
        periodTo: payments.get(paid.at(-1)?.orderId ?? '')?.paidAt ?? items.at(-1)!.occurredAt,
      };
    },
  } as ErpHistoryStore;
  return new ErpService(store);
}

describe('ErpService - historial crediticio persistente', () => {
  it('registra una venta una vez aunque el worker repita la entrega', async () => {
    const service = serviceWithStore();
    const key = 'erp-sale:order-1:customer-new';
    await expect(service.recordCustomerSale('customer-new', sale, key)).resolves.toMatchObject({ duplicate: false });
    await expect(service.recordCustomerSale('customer-new', sale, key)).resolves.toMatchObject({ duplicate: true });
    const history = await service.getCustomerCreditHistory('customer-new');
    expect(history.purchases.orderCount).toBe(1);
    expect(history.payments.unpaidCount).toBe(1);
  });

  it('falla primero y permite que el Outbox entregue después', async () => {
    const service = serviceWithStore();
    service.setScenario('FAIL_FIRST_N', 1);
    const key = 'erp-sale:order-1:customer-retry';
    await expect(service.recordCustomerSale('customer-retry', sale, key)).rejects.toThrow('Simulated ERP failure');
    await expect(service.recordCustomerSale('customer-retry', sale, key)).resolves.toMatchObject({ duplicate: false });
  });

  it('no acepta una clave incorrecta o reutilizada con otros datos', async () => {
    const service = serviceWithStore();
    await expect(service.recordCustomerSale('customer-new', sale, 'wrong-key')).rejects.toThrow('Idempotency-Key no corresponde');
    const key = 'erp-sale:order-1:customer-new';
    await service.recordCustomerSale('customer-new', sale, key);
    await expect(service.recordCustomerSale('customer-new', { ...sale, amountMinor: 100 }, key)).rejects.toThrow('Venta diferente');
  });

  it('no registra pagos aislados y cuenta una vez el pago confirmado', async () => {
    const service = serviceWithStore();
    const saleKey = 'erp-sale:order-1:customer-new';
    const paymentKey = 'erp-payment:order-1:customer-new';
    await expect(service.recordCustomerPayment('customer-new', payment, paymentKey)).rejects.toThrow('Venta no registrada');
    await service.recordCustomerSale('customer-new', sale, saleKey);
    await expect(service.recordCustomerPayment('customer-new', payment, paymentKey)).resolves.toMatchObject({ duplicate: false });
    await expect(service.recordCustomerPayment('customer-new', payment, paymentKey)).resolves.toMatchObject({ duplicate: true });
    const history = await service.getCustomerCreditHistory('customer-new');
    expect(history.payments).toMatchObject({ dueCount: 1, paidOnTimeCount: 1, unpaidCount: 0 });
  });

  it('rechaza una clave o un payload de pago inválidos', async () => {
    const service = serviceWithStore();
    await service.recordCustomerSale('customer-new', sale, 'erp-sale:order-1:customer-new');
    await expect(service.recordCustomerPayment('customer-new', payment, 'otra-clave')).rejects.toThrow('Idempotency-Key no corresponde');
    await expect(service.recordCustomerPayment('customer-new', { ...payment, paidAt: 'fecha' }, 'erp-payment:order-1:customer-new'))
      .rejects.toThrow('Payload de pago inválido');
  });

  it('reset conserva el historial y readiness consulta la persistencia', async () => {
    const service = serviceWithStore();
    await service.recordCustomerSale('customer-new', sale, 'erp-sale:order-1:customer-new');
    await expect(service.getReadiness()).resolves.toMatchObject({ status: 'ok' });
    service.reset();
    const history = await service.getCustomerCreditHistory('customer-new');
    expect(history.purchases.orderCount).toBe(1);
  });
});
