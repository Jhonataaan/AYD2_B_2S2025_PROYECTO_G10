import { describe, expect, it } from 'vitest';
import { ErpService } from './erp.service.js';
import {
  ErpHistoryConflictError, ErpHistoryStore, ErpSaleNotFoundError,
  type ErpPaymentEntry, type ErpSaleEntry,
} from './erp-history.store.js';

// Fechas relativas a "ahora": la mora depende del vencimiento (venta + plazo).
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();
const sale = { orderId: 'order-1', amountMinor: 25000, currency: 'GTQ', occurredAt: daysAgo(2) };
const payment = { orderId: 'order-1', paidAt: daysAgo(1) };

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
    async getHistory(customerId: string, creditTermDays: number) {
      const items = [...sales.values()].filter((entry) => entry.customerId === customerId);
      if (!items.length) return null;
      const paid = items.filter((entry) => payments.has(entry.orderId));
      // Igual que la consulta SQL: impaga solo si ya venció (venta + plazo) y no tiene pago.
      const overdueUnpaid = items.filter((entry) => !payments.has(entry.orderId)
        && Date.parse(entry.occurredAt) + creditTermDays * DAY_MS < Date.now());
      return {
        overdueUnpaidCount: overdueUnpaid.length,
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
    // La venta es de hace 2 días: aún no vence, no cuenta como impaga.
    expect(history.payments.unpaidCount).toBe(0);
  });

  describe('impaga solo si está vencida (SGO3-14, H-21)', () => {
    async function historyWith(occurredDaysAgo: number, paid: boolean) {
      const service = serviceWithStore();
      const entry = { ...sale, occurredAt: daysAgo(occurredDaysAgo) };
      await service.recordCustomerSale('customer-due', entry, 'erp-sale:order-1:customer-due');
      if (paid) {
        await service.recordCustomerPayment('customer-due', payment, 'erp-payment:order-1:customer-due');
      }
      return (await service.getCustomerCreditHistory('customer-due')).payments;
    }

    it('una venta no vencida y sin pago no cuenta como impaga', async () => {
      expect(await historyWith(2, false)).toMatchObject({ dueCount: 1, unpaidCount: 0 });
    });

    it('una venta vencida y sin pago cuenta como impaga', async () => {
      expect(await historyWith(40, false)).toMatchObject({ dueCount: 1, unpaidCount: 1 });
    });

    it('una venta vencida y pagada no cuenta como impaga', async () => {
      expect(await historyWith(40, true)).toMatchObject({ dueCount: 1, paidOnTimeCount: 1, unpaidCount: 0 });
    });

    it('la venta de la compra en evaluación no cambia la mora: da igual si llega antes o después', async () => {
      const service = serviceWithStore();
      for (const [index, days] of [40, 35].entries()) {
        const orderId = `order-paid-${index}`;
        await service.recordCustomerSale('customer-order', { ...sale, orderId, occurredAt: daysAgo(days) }, `erp-sale:${orderId}:customer-order`);
        await service.recordCustomerPayment('customer-order', { orderId, paidAt: daysAgo(days - 1) }, `erp-payment:${orderId}:customer-order`);
      }
      // Evaluación antes de que el worker entregue la venta de la compra actual.
      const before = (await service.getCustomerCreditHistory('customer-order')).payments;
      await service.recordCustomerSale('customer-order', { ...sale, orderId: 'order-current', occurredAt: daysAgo(0) }, 'erp-sale:order-current:customer-order');
      // Evaluación después de que la venta ya llegó al ERP.
      const after = (await service.getCustomerCreditHistory('customer-order')).payments;

      expect(before.unpaidCount).toBe(0);
      expect(after.unpaidCount).toBe(0);
      expect(after.dueCount).toBe(before.dueCount + 1);
    });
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
