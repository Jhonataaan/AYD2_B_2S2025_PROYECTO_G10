import { ConflictException } from '@nestjs/common';
import { PayklikAdminService } from './payklik-admin.service.js';
import { PayklikService } from './payklik.service.js';
import { PayklikStoreRepository } from './infrastructure/payklik-store.repository.js';

describe('PayklikService', () => {
  let repository: PayklikStoreRepository;
  let service: PayklikService;
  let admin: PayklikAdminService;

  const payment = {
    orderId: 'order-1',
    amount: { amountMinor: 15000, currency: 'GTQ' },
    method: 'CARD',
    paymentToken: 'tok_demo_visa',
  };

  beforeEach(() => {
    repository = new PayklikStoreRepository();
    service = new PayklikService(repository);
    admin = new PayklikAdminService(repository);
  });

  describe('validación', () => {
    it('exige Idempotency-Key, método CARD y monto válido', async () => {
      await expect(
        service.createPayment(payment, undefined),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        service.createPayment({ ...payment, method: 'BANK_TRANSFER' }, 'k-1'),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        service.createPayment(
          { ...payment, amount: { amountMinor: 10.5, currency: 'GTQ' } },
          'k-1',
        ),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        service.createPayment(
          { ...payment, amount: { amountMinor: 100, currency: 'gtq' } },
          'k-1',
        ),
      ).rejects.toMatchObject({ status: 400 });
    });

    it('rechaza PAN, CVV y tokens con forma de número de tarjeta', async () => {
      await expect(
        service.createPayment(
          { ...payment, cardNumber: '4111111111111111' },
          'k-1',
        ),
      ).rejects.toMatchObject({
        status: 400,
        response: { code: 'SENSITIVE_DATA_NOT_ALLOWED' },
      });
      await expect(
        service.createPayment({ ...payment, cvv: '123' }, 'k-1'),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        service.createPayment(
          { ...payment, paymentToken: '4111111111111111' },
          'k-1',
        ),
      ).rejects.toMatchObject({
        status: 400,
        response: { code: 'INVALID_PAYMENT_TOKEN' },
      });
      expect(service.listPayments({}).meta.total).toBe(0);
    });
  });

  describe('cobros e idempotencia', () => {
    it('aprueba el cobro y no expone el token de pago', async () => {
      const created = await service.createPayment(payment, 'key-1');

      expect(created).toMatchObject({
        orderId: 'order-1',
        amountMinor: 15000,
        currency: 'GTQ',
        status: 'APPROVED',
        idempotencyKey: 'key-1',
        refundedAmountMinor: 0,
      });
      expect(created.reference).toMatch(/^PK-[0-9A-F]{12}$/);
      expect(created.authorizationCode).toMatch(/^[0-9A-F]{6}$/);
      expect(JSON.stringify(created)).not.toContain('tok_demo_visa');
    });

    it('repetir la misma llave devuelve el mismo pago sin duplicarlo', async () => {
      const first = await service.createPayment(payment, 'key-1');
      const replay = await service.createPayment(payment, 'key-1');

      expect(replay).toEqual(first);
      expect(service.listPayments({}).meta.total).toBe(1);
    });

    it('rechaza reutilizar la llave con otro monto', async () => {
      await service.createPayment(payment, 'key-1');

      await expect(
        service.createPayment(
          { ...payment, amount: { amountMinor: 999, currency: 'GTQ' } },
          'key-1',
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('permite consultar por id y por llave, y responde 404 si no existe', async () => {
      const created = await service.createPayment(payment, 'key-1');

      expect(service.getPayment(created.paymentId)).toEqual(created);
      expect(service.getPaymentByIdempotencyKey('key-1')).toEqual(created);
      expect(() => service.getPayment('missing')).toThrowError(
        expect.objectContaining({ status: 404 }),
      );
      expect(() => service.getPaymentByIdempotencyKey('missing')).toThrowError(
        expect.objectContaining({ status: 404 }),
      );
    });
  });

  describe('escenarios', () => {
    it('REJECTED registra el pago como rechazado', async () => {
      admin.setScenario({ scenario: 'REJECTED' });

      const rejected = await service.createPayment(payment, 'key-1');

      expect(rejected).toMatchObject({
        status: 'REJECTED',
        authorizationCode: null,
        failureCode: 'CARD_DECLINED',
      });
    });

    it('HTTP_500 falla sin registrar el pago y se recupera al volver a SUCCESS', async () => {
      admin.setScenario({ scenario: 'HTTP_500' });

      await expect(
        service.createPayment(payment, 'key-1'),
      ).rejects.toMatchObject({ status: 500 });
      expect(service.listPayments({}).meta.total).toBe(0);

      admin.setScenario({ scenario: 'SUCCESS' });
      await expect(
        service.createPayment(payment, 'key-1'),
      ).resolves.toMatchObject({ status: 'APPROVED' });
    });

    it('FAIL_FIRST_N falla N veces y luego acepta la misma operación', async () => {
      admin.setScenario({ scenario: 'FAIL_FIRST_N', failFirstN: 2 });

      await expect(
        service.createPayment(payment, 'key-1'),
      ).rejects.toMatchObject({ status: 503 });
      await expect(
        service.createPayment(payment, 'key-1'),
      ).rejects.toMatchObject({ status: 503 });
      await expect(
        service.createPayment(payment, 'key-1'),
      ).resolves.toMatchObject({ status: 'APPROVED' });
      expect(service.listPayments({}).meta.total).toBe(1);
    });

    it('INTERMITTENT_FAILURE falla una de cada tres solicitudes', async () => {
      admin.setScenario({ scenario: 'INTERMITTENT_FAILURE' });

      const outcomes: string[] = [];
      for (let attempt = 1; attempt <= 6; attempt += 1) {
        outcomes.push(
          await service
            .createPayment(payment, `key-${attempt}`)
            .then(() => 'OK')
            .catch(() => 'FAIL'),
        );
      }

      expect(outcomes).toEqual(['OK', 'OK', 'FAIL', 'OK', 'OK', 'FAIL']);
    });

    it('TIMEOUT_BEFORE_PROCESSING corta la respuesta y no procesa el pago', async () => {
      admin.setScenario({
        scenario: 'TIMEOUT_BEFORE_PROCESSING',
        delayMs: 5,
      });

      await expect(
        service.createPayment(payment, 'key-1'),
      ).rejects.toMatchObject({ status: 504 });
      expect(() => service.getPaymentByIdempotencyKey('key-1')).toThrowError(
        expect.objectContaining({ status: 404 }),
      );
    });

    it('TIMEOUT_AFTER_PROCESSING conserva un pago consultable y reintentable', async () => {
      admin.setScenario({
        scenario: 'TIMEOUT_AFTER_PROCESSING',
        delayMs: 5,
      });

      await expect(
        service.createPayment(payment, 'key-1'),
      ).rejects.toMatchObject({ status: 504 });

      const stored = service.getPaymentByIdempotencyKey('key-1');
      expect(stored.status).toBe('APPROVED');
      await expect(service.createPayment(payment, 'key-1')).resolves.toEqual(
        stored,
      );
      expect(service.listPayments({}).meta.total).toBe(1);
    });

    it('cuenta las solicitudes y reset restaura el estado inicial', async () => {
      await service.createPayment(payment, 'key-1');
      await service.createPayment(payment, 'key-1');
      admin.setScenario({ scenario: 'HTTP_500' });

      expect(admin.getScenario().requestCount).toBe(2);

      admin.reset();
      expect(admin.getScenario()).toMatchObject({
        scenario: 'SUCCESS',
        requestCount: 0,
      });
      expect(service.listPayments({}).meta.total).toBe(0);
    });
  });

  describe('reembolsos', () => {
    it('reembolsa parcialmente y luego por completo', async () => {
      const created = await service.createPayment(payment, 'key-1');

      const partial = await service.refundPayment(
        created.paymentId,
        { amount: { amountMinor: 5000, currency: 'GTQ' } },
        'refund-1',
      );
      expect(partial).toMatchObject({
        paymentStatus: 'APPROVED',
        refundedAmountMinor: 5000,
        remainingAmountMinor: 10000,
      });

      const rest = await service.refundPayment(
        created.paymentId,
        undefined,
        'refund-2',
      );
      expect(rest).toMatchObject({
        paymentStatus: 'REFUNDED',
        refundedAmountMinor: 15000,
        remainingAmountMinor: 0,
      });
    });

    it('repetir la llave del reembolso no lo duplica', async () => {
      const created = await service.createPayment(payment, 'key-1');
      const first = await service.refundPayment(
        created.paymentId,
        {},
        'refund-1',
      );
      const replay = await service.refundPayment(
        created.paymentId,
        {},
        'refund-1',
      );

      expect(replay).toEqual(first);
      expect(service.getPayment(created.paymentId).refunds).toHaveLength(1);
    });

    it('rechaza excesos, pagos rechazados y llaves reutilizadas', async () => {
      const created = await service.createPayment(payment, 'key-1');

      await expect(
        service.refundPayment(
          created.paymentId,
          { amount: { amountMinor: 15001, currency: 'GTQ' } },
          'refund-1',
        ),
      ).rejects.toMatchObject({ status: 422 });
      await expect(
        service.refundPayment(
          created.paymentId,
          { amount: { amountMinor: 100, currency: 'USD' } },
          'refund-1',
        ),
      ).rejects.toMatchObject({ status: 400 });

      await service.refundPayment(created.paymentId, {}, 'refund-full');
      await expect(
        service.refundPayment(created.paymentId, {}, 'refund-again'),
      ).rejects.toMatchObject({ status: 409 });

      admin.setScenario({ scenario: 'REJECTED' });
      const rejected = await service.createPayment(payment, 'key-2');
      await expect(
        service.refundPayment(rejected.paymentId, {}, 'refund-x'),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'PAYMENT_NOT_REFUNDABLE' },
      });
    });

    it('los escenarios de falla también aplican a los reembolsos', async () => {
      const created = await service.createPayment(payment, 'key-1');
      admin.setScenario({ scenario: 'FAIL_FIRST_N', failFirstN: 1 });

      await expect(
        service.refundPayment(created.paymentId, {}, 'refund-1'),
      ).rejects.toMatchObject({ status: 503 });
      await expect(
        service.refundPayment(created.paymentId, {}, 'refund-1'),
      ).resolves.toMatchObject({ paymentStatus: 'REFUNDED' });
    });
  });

  describe('historial', () => {
    it('pagina y filtra por estado', async () => {
      await service.createPayment(payment, 'key-1');
      await service.createPayment(payment, 'key-2');
      admin.setScenario({ scenario: 'REJECTED' });
      await service.createPayment(payment, 'key-3');

      expect(service.listPayments({ limit: '2' }).meta).toMatchObject({
        total: 3,
        totalPages: 2,
        limit: 2,
      });
      expect(service.listPayments({ status: 'REJECTED' }).meta.total).toBe(1);
      expect(() => service.listPayments({ status: 'UNKNOWN' })).toThrowError(
        expect.objectContaining({ status: 400 }),
      );
      expect(() => service.listPayments({ limit: '0' })).toThrowError(
        expect.objectContaining({ status: 400 }),
      );
    });
  });
});

describe('PayklikAdminService', () => {
  let admin: PayklikAdminService;

  beforeEach(() => {
    admin = new PayklikAdminService(new PayklikStoreRepository());
  });

  it('valida escenario, failFirstN y delayMs', () => {
    expect(() => admin.setScenario({ scenario: 'CHAOS' })).toThrowError(
      expect.objectContaining({ status: 400 }),
    );
    expect(() => admin.setScenario({ scenario: 'FAIL_FIRST_N' })).toThrowError(
      expect.objectContaining({ status: 400 }),
    );
    expect(() =>
      admin.setScenario({ scenario: 'SUCCESS', failFirstN: 2 }),
    ).toThrowError(expect.objectContaining({ status: 400 }));
    expect(() =>
      admin.setScenario({ scenario: 'HTTP_500', delayMs: 100 }),
    ).toThrowError(expect.objectContaining({ status: 400 }));
    expect(() =>
      admin.setScenario({
        scenario: 'TIMEOUT_AFTER_PROCESSING',
        delayMs: 70000,
      }),
    ).toThrowError(expect.objectContaining({ status: 400 }));
  });

  it('usa un retraso por defecto mayor a 5 s en los escenarios TIMEOUT', () => {
    const state = admin.setScenario({ scenario: 'TIMEOUT_BEFORE_PROCESSING' });

    expect(state.delayMs).toBeGreaterThan(5000);
  });
});
