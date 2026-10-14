import { BadRequestException, ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type {
  AuthUserContext,
  CartDto,
  CartSnapshot,
  CreateCheckoutDto,
  OperationContext,
} from '@sgo/contracts';
import { CheckoutService } from './checkout.service.js';

describe('CheckoutService', () => {
  let service: CheckoutService;
  let mockDataSource: {
    query: ReturnType<typeof vi.fn>;
    createQueryRunner: ReturnType<typeof vi.fn>;
  };
  let mockQueryRunner: {
    manager: object;
    connect: ReturnType<typeof vi.fn>;
    startTransaction: ReturnType<typeof vi.fn>;
    commitTransaction: ReturnType<typeof vi.fn>;
    rollbackTransaction: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };
  let mockCartService: {
    getOrCreateCart: ReturnType<typeof vi.fn>;
    clearCart: ReturnType<typeof vi.fn>;
  };
  let mockReservationPort: {
    reserve: ReturnType<typeof vi.fn>;
    consume: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
  };
  let mockPaymentPort: {
    authorize: ReturnType<typeof vi.fn>;
    refund: ReturnType<typeof vi.fn>;
  };
  let mockCreditEligibilityPort: {
    evaluateEligibility: ReturnType<typeof vi.fn>;
  };
  let mockCreditApplicationPort: {
    createApplication: ReturnType<typeof vi.fn>;
    getApplicationByOrderId: ReturnType<typeof vi.fn>;
    getApplicationById: ReturnType<typeof vi.fn>;
  };
  let mockOrdersService: {
    transitionOrderStatus: ReturnType<typeof vi.fn>;
  };
  let mockOutboxService: {
    enqueue: ReturnType<typeof vi.fn>;
  };

  const sampleUser: AuthUserContext = {
    id: 'cust-123',
    email: 'cliente@megastore.com',
    fullName: 'Cliente de Prueba',
    roles: ['CLIENT'],
    channel: 'WEB',
  };

  const sampleContext: OperationContext = {
    actorId: 'cust-123',
    correlationId: 'corr-xyz',
    idempotencyKey: 'idem-key-100',
  };

  const sampleSnapshot: CartSnapshot = {
    cartId: 'cart-1',
    customerId: 'cust-123',
    channel: 'WEB',
    version: 1,
    capturedAt: new Date().toISOString(),
    total: { amountMinor: 35000, currency: 'GTQ' },
    items: [
      {
        product: {
          productId: 'prod-1',
          skuId: 'sku-1',
          sku: 'SKU-001',
          name: 'Laptop Gamer 16GB',
          unitPrice: { amountMinor: 35000, currency: 'GTQ' },
          attributes: { ram: '16GB' },
        },
        quantity: 1,
        subtotal: { amountMinor: 35000, currency: 'GTQ' },
      },
    ],
  };

  const sampleCartDto: CartDto = {
    id: 'cart-1',
    customerId: 'cust-123',
    channel: 'WEB',
    version: 1,
    items: [
      {
        id: 'item-1',
        skuId: 'sku-1',
        skuCode: 'SKU-001',
        productName: 'Laptop Gamer 16GB',
        productSlug: 'laptop-gamer-16gb',
        attributes: { ram: '16GB' },
        unitPrice: { amount: 350, formatted: 'GTQ 350.00', currency: 'GTQ' },
        quantity: 1,
        subtotal: { amount: 350, formatted: 'GTQ 350.00', currency: 'GTQ' },
      },
    ],
    subtotal: { amount: 350, formatted: 'GTQ 350.00', currency: 'GTQ' },
    total: { amount: 350, formatted: 'GTQ 350.00', currency: 'GTQ' },
    totalItems: 1,
    snapshot: sampleSnapshot,
    updatedAt: new Date().toISOString(),
  };

  const sampleDeliveryDto: CreateCheckoutDto = {
    channel: 'WEB',
    delivery: {
      method: 'HOME_DELIVERY',
      recipientName: 'Carlos Martinez',
      phone: '+502 5555-1234',
      addressLine: 'Zona 10, Edificio Las Americas Oficina 502',
      city: 'Ciudad de Guatemala',
      department: 'Guatemala',
      notes: 'Entregar en recepcion',
    },
  };

  const mockOrderRow = {
    id: 'order-uuid-1',
    order_number: 'ORD-20260920-ABCD12',
    customer_id: 'cust-123',
    channel: 'WEB',
    reservation_id: 'res-auto-1',
    total_amount: '350.00',
    total_currency: 'GTQ',
    status: 'PENDING_PAYMENT',
    idempotency_key: 'idem-key-100',
    created_at: new Date('2026-09-20T10:00:00Z'),
    updated_at: new Date('2026-09-20T10:00:00Z'),
  };

  const mockOrderItemRow = {
    id: 'item-uuid-1',
    order_id: 'order-uuid-1',
    sku_id: 'sku-1',
    sku: 'SKU-001',
    product_name: 'Laptop Gamer 16GB',
    quantity: 1,
    unit_price_amount: '350.00',
    unit_price_currency: 'GTQ',
    subtotal_amount: '350.00',
    subtotal_currency: 'GTQ',
    attributes: { ram: '16GB' },
    created_at: new Date('2026-09-20T10:00:00Z'),
  };

  const mockDeliveryRow = {
    id: 'del-uuid-1',
    order_id: 'order-uuid-1',
    method: 'HOME_DELIVERY',
    recipient_name: 'Carlos Martinez',
    phone: '+502 5555-1234',
    address_line: 'Zona 10, Edificio Las Americas Oficina 502',
    city: 'Ciudad de Guatemala',
    department: 'Guatemala',
    store_location_id: null,
    notes: 'Entregar en recepcion',
    created_at: new Date('2026-09-20T10:00:00Z'),
  };

  const mockHistoryRow = {
    id: 'hist-uuid-1',
    order_id: 'order-uuid-1',
    previous_status: null,
    new_status: 'PENDING_PAYMENT',
    actor_id: 'cust-123',
    actor_role: 'CUSTOMER',
    reason: 'Orden creada exitosamente',
    correlation_id: 'corr-xyz',
    created_at: new Date('2026-09-20T10:00:00Z'),
  };

  beforeEach(() => {
    mockQueryRunner = {
      manager: {},
      connect: vi.fn().mockResolvedValue(undefined),
      startTransaction: vi.fn().mockResolvedValue(undefined),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      rollbackTransaction: vi.fn().mockResolvedValue(undefined),
      release: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue([]),
    };

    mockDataSource = {
      query: vi.fn(),
      createQueryRunner: vi.fn().mockReturnValue(mockQueryRunner),
    };

    mockCartService = {
      getOrCreateCart: vi.fn().mockResolvedValue(sampleCartDto),
      clearCart: vi.fn().mockResolvedValue(undefined),
    };

    mockReservationPort = {
      reserve: vi.fn().mockResolvedValue({
        reservationId: 'res-auto-1',
        expiresAt: new Date(Date.now() + 900000).toISOString(),
        items: [{ sku: 'SKU-001', quantity: 1, locationId: 'DC-01' }],
      }),
      consume: vi.fn().mockResolvedValue(undefined),
      release: vi.fn().mockResolvedValue(undefined),
    };

    mockPaymentPort = {
      authorize: vi.fn().mockResolvedValue({
        paymentId: 'pay-1',
        status: 'AUTHORIZED',
        transactionReference: 'TX-123',
      }),
      refund: vi.fn().mockResolvedValue(undefined),
    };

    mockCreditEligibilityPort = {
      evaluateEligibility: vi.fn().mockResolvedValue({
        status: 'ELIGIBLE',
        policyVersion: 'v1.0.0-mock',
        evaluatedAt: new Date().toISOString(),
        publicReasonCodes: [],
      }),
    };

    mockCreditApplicationPort = {
      createApplication: vi.fn().mockResolvedValue({
        applicationId: 'app-test-1',
        orderId: 'ord-test-1',
        status: 'PENDING_EVALUATION',
        requestedAmount: { amountMinor: 25000, currency: 'GTQ' },
        repaymentPeriodDays: 30,
        createdAt: new Date().toISOString(),
        publicReasonCodes: [],
      }),
      getApplicationByOrderId: vi.fn().mockResolvedValue(null),
      getApplicationById: vi.fn().mockResolvedValue(null),
    };

    mockOrdersService = {
      transitionOrderStatus: vi.fn().mockResolvedValue({
        id: 'ord-123',
        status: 'PENDING_PAYMENT',
      }),
    };

    mockOutboxService = {
      enqueue: vi.fn().mockResolvedValue('outbox-job-1'),
    };

    service = new CheckoutService(
      mockDataSource as unknown as DataSource,
      mockCartService as any,
      mockReservationPort as any,
      mockPaymentPort as any,
      mockCreditEligibilityPort as any,
      mockCreditApplicationPort as any,
      mockOrdersService as any,
      mockOutboxService as any,
    );
  });

  describe('Validation & Error Handling', () => {
    it('throws BadRequestException if idempotencyKey is missing or empty', async () => {
      await expect(
        service.processCheckout(sampleUser, sampleDeliveryDto, {
          actorId: 'cust-123',
          correlationId: 'corr-no-idempotency',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException if cart is empty', async () => {
      mockDataSource.query.mockResolvedValueOnce([]); // no existing order for idempotency
      mockCartService.getOrCreateCart.mockResolvedValueOnce({
        ...sampleCartDto,
        items: [],
      });

      await expect(
        service.processCheckout(sampleUser, sampleDeliveryDto, sampleContext),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException if store pickup does not specify storeLocationId', async () => {
      mockDataSource.query.mockResolvedValueOnce([]); // no existing order for idempotency
      const invalidPickupDto: CreateCheckoutDto = {
        delivery: {
          method: 'STORE_PICKUP',
        },
      };

      await expect(
        service.processCheckout(sampleUser, invalidPickupDto, sampleContext),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException if reservation fails due to insufficient inventory or expiration', async () => {
      mockDataSource.query.mockResolvedValueOnce([]); // no existing order
      mockReservationPort.reserve.mockRejectedValueOnce(
        new Error('Stock insuficiente para el SKU SKU-001'),
      );

      await expect(
        service.processCheckout(sampleUser, sampleDeliveryDto, sampleContext),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('Idempotency Handling', () => {
    it('returns existing order and delivery directly if idempotency key is already registered', async () => {
      // 1. Existing order found by idempotency key
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('orders"."orders" WHERE "idempotency_key"')) {
          return [mockOrderRow];
        }
        if (sql.includes('orders"."orders" WHERE "id" = $1')) {
          return [mockOrderRow];
        }
        if (sql.includes('orders"."order_items" WHERE "order_id" = $1')) {
          return [mockOrderItemRow];
        }
        if (sql.includes('orders"."order_status_history" WHERE "order_id" = $1')) {
          return [mockHistoryRow];
        }
        if (sql.includes('orders"."order_deliveries" WHERE "order_id" = $1')) {
          return [mockDeliveryRow];
        }
        if (sql.includes('integration"."outbox_jobs"')) {
          return [{ id: 'outbox-msg-1' }];
        }
        return [];
      });

      const result = await service.processCheckout(
        sampleUser,
        sampleDeliveryDto,
        sampleContext,
      );

      expect(result).toBeDefined();
      expect(result.order.id).toBe('order-uuid-1');
      expect(result.order.orderNumber).toBe('ORD-20260920-ABCD12');
      expect(result.delivery.method).toBe('HOME_DELIVERY');
      expect(result.paymentRedirectUrl).toBe('/orders/order-uuid-1/payment');
      expect(result.outboxMessageId).toBe('outbox-msg-1');
      expect(mockQueryRunner.startTransaction).not.toHaveBeenCalled();
      expect(mockReservationPort.reserve).not.toHaveBeenCalled();
    });
  });

  describe('Successful Checkout Execution', () => {
    it('executes an atomic transaction and enqueues the order event in the Outbox', async () => {
      const lifecycle: string[] = [];
      mockQueryRunner.commitTransaction.mockImplementation(async () => {
        lifecycle.push('commit');
      });
      mockQueryRunner.release.mockImplementation(async () => {
        lifecycle.push('release');
      });
      mockCartService.clearCart.mockImplementation(async () => {
        lifecycle.push('clearCart');
      });

      // No existing order for idempotency
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('orders"."orders" WHERE "idempotency_key"')) {
          return [];
        }
        if (sql.includes('orders"."orders" WHERE "id" = $1')) {
          return [mockOrderRow];
        }
        if (sql.includes('orders"."order_items" WHERE "order_id" = $1')) {
          return [mockOrderItemRow];
        }
        if (sql.includes('orders"."order_status_history" WHERE "order_id" = $1')) {
          return [mockHistoryRow];
        }
        return [];
      });

      const result = await service.processCheckout(
        sampleUser,
        sampleDeliveryDto,
        sampleContext,
      );

      expect(result).toBeDefined();
      expect(mockReservationPort.reserve).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.startTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
      expect(mockCartService.clearCart).toHaveBeenCalledWith('cust-123', 'WEB');
      expect(lifecycle.indexOf('commit')).toBeLessThan(lifecycle.indexOf('clearCart'));
      expect(lifecycle.indexOf('release')).toBeLessThan(lifecycle.indexOf('clearCart'));
      expect(mockReservationPort.consume).toHaveBeenCalledWith(
        'res-auto-1',
        sampleContext,
      );
      expect(result.paymentRedirectUrl).toContain('/payment');
      expect(result.outboxMessageId).toBe('outbox-job-1');
      expect(mockOutboxService.enqueue).toHaveBeenCalledTimes(2);
      const [transactionManager, job] = mockOutboxService.enqueue.mock.calls[0];
      expect(transactionManager).toBe(mockQueryRunner.manager);
      const insertedOrderId = mockQueryRunner.query.mock.calls[0]?.[1]?.[0];
      expect(job.aggregateId).toBe(insertedOrderId);
      expect(job.deduplicationKey).toBe(`order-placed:${insertedOrderId}`);
      expect(job).toMatchObject({
        jobType: 'orders.order-placed.v1',
        aggregateType: 'ORDER',
        payloadVersion: 1,
        correlationId: sampleContext.correlationId,
      });
      expect(job.payload.orderId).toBe(insertedOrderId);
      expect(job.payload).not.toHaveProperty('delivery');
      expect(job.payload).not.toHaveProperty('phone');
      expect(job.payload).not.toHaveProperty('addressLine');
      const [erpTransactionManager, erpJob] =
        mockOutboxService.enqueue.mock.calls[1];
      expect(erpTransactionManager).toBe(mockQueryRunner.manager);
      expect(erpJob).toMatchObject({
        jobType: 'erp.customer-sale-registration.v1',
        aggregateType: 'ORDER',
        aggregateId: insertedOrderId,
        payloadVersion: 1,
        deduplicationKey: `erp-sale-registration:${insertedOrderId}`,
        correlationId: sampleContext.correlationId,
        payload: {
          orderId: insertedOrderId,
          customerId: 'cust-123',
          amountMinor: 35000,
          currency: 'GTQ',
        },
      });
      expect(
        mockQueryRunner.query.mock.calls.some(([sql]) =>
          String(sql).includes('outbox_messages'),
        ),
      ).toBe(false);
    });

    it('rolls back the order if the Outbox enqueue fails', async () => {
      mockDataSource.query.mockResolvedValueOnce([]);
      mockOutboxService.enqueue.mockRejectedValueOnce(
        new Error('No se pudo guardar el trabajo del Outbox.'),
      );

      await expect(
        service.processCheckout(sampleUser, sampleDeliveryDto, sampleContext),
      ).rejects.toThrow('No se pudo guardar el trabajo del Outbox.');

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(mockReservationPort.consume).not.toHaveBeenCalled();
    });

    it('rolls back transaction cleanly if any query fails during order creation', async () => {
      mockDataSource.query.mockResolvedValueOnce([]); // no existing order
      mockQueryRunner.query.mockRejectedValueOnce(
        new Error('Database disk error'),
      );

      await expect(
        service.processCheckout(sampleUser, sampleDeliveryDto, sampleContext),
      ).rejects.toThrow('Database disk error');

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
      expect(mockReservationPort.consume).not.toHaveBeenCalled();
    });
  });

  describe('Credit Payment Mode & Double Route (Fase 3 / ADR-025)', () => {
    const creditCheckoutDto: CreateCheckoutDto = {
      ...sampleDeliveryDto,
      paymentMode: 'CREDIT_30_DAYS',
    };

    it('creates order with CREDIT_PENDING status and enqueues credit application', async () => {
      mockDataSource.query.mockResolvedValueOnce([]); // No existing order
      // mock query for getOrderDtoById
      mockDataSource.query
        .mockResolvedValueOnce([
          {
            id: 'ord-credit-1',
            order_number: 'ORD-202610-CR1',
            customer_id: 'cust-123',
            channel: 'WEB',
            reservation_id: 'res-1',
            total_amount: '250.00',
            total_currency: 'GTQ',
            status: 'CREDIT_PENDING',
            created_at: new Date(),
            updated_at: new Date(),
          },
        ]) // order
        .mockResolvedValueOnce([]) // items
        .mockResolvedValueOnce([]); // history

      const result = await service.processCheckout(
        sampleUser,
        creditCheckoutDto,
        sampleContext,
      );

      expect(result.paymentMode).toBe('CREDIT_30_DAYS');
      expect(result.order.status).toBe('CREDIT_PENDING');
      expect(result.paymentRedirectUrl).toContain('/orders/');
      expect(result.paymentRedirectUrl).not.toContain('/payment');
      expect(result.creditApplication).toBeDefined();
      expect(result.creditApplication?.status).toBe('PENDING_EVALUATION');
      expect(mockCreditEligibilityPort.evaluateEligibility).toHaveBeenCalledTimes(1);
      expect(mockCreditApplicationPort.createApplication).toHaveBeenCalledTimes(1);
    });

    it('rejects checkout when customer is INELIGIBLE for credit', async () => {
      mockDataSource.query.mockResolvedValueOnce([]); // No existing order
      mockCreditEligibilityPort.evaluateEligibility.mockResolvedValueOnce({
        status: 'INELIGIBLE',
        policyVersion: 'v1.0.0',
        evaluatedAt: new Date().toISOString(),
        publicReasonCodes: ['POLICY_CRITERIA_NOT_MET'],
      });

      await expect(
        service.processCheckout(sampleUser, creditCheckoutDto, sampleContext),
      ).rejects.toThrow(BadRequestException);

      expect(mockQueryRunner.startTransaction).not.toHaveBeenCalled();
      expect(mockCreditApplicationPort.createApplication).not.toHaveBeenCalled();
    });

    it('rejects checkout when credit evaluation is INDETERMINATE (service unavailable)', async () => {
      mockDataSource.query.mockResolvedValueOnce([]); // No existing order
      mockCreditEligibilityPort.evaluateEligibility.mockResolvedValueOnce({
        status: 'INDETERMINATE',
        policyVersion: 'v1.0.0',
        evaluatedAt: new Date().toISOString(),
        publicReasonCodes: ['HISTORY_UNAVAILABLE'],
      });

      await expect(
        service.processCheckout(sampleUser, creditCheckoutDto, sampleContext),
      ).rejects.toThrow(BadRequestException);

      expect(mockQueryRunner.startTransaction).not.toHaveBeenCalled();
    });

    it('replays existing credit order when idempotency key collides', async () => {
      mockDataSource.query
        .mockResolvedValueOnce([
          {
            id: 'ord-credit-idem',
            order_number: 'ORD-CR-IDEM',
            customer_id: 'cust-123',
            channel: 'WEB',
            reservation_id: 'res-idem',
            total_amount: '250.00',
            total_currency: 'GTQ',
            status: 'CREDIT_PENDING',
            idempotency_key: 'idem-key-100',
            created_at: new Date(),
            updated_at: new Date(),
          },
        ]) // findExistingCheckoutResult order query
        .mockResolvedValueOnce([
          {
            id: 'ord-credit-idem',
            order_number: 'ORD-CR-IDEM',
            customer_id: 'cust-123',
            channel: 'WEB',
            reservation_id: 'res-idem',
            total_amount: '250.00',
            total_currency: 'GTQ',
            status: 'CREDIT_PENDING',
            created_at: new Date(),
            updated_at: new Date(),
          },
        ]) // getOrderDtoById
        .mockResolvedValueOnce([]) // items
        .mockResolvedValueOnce([]) // history
        .mockResolvedValueOnce([]) // deliveries
        .mockResolvedValueOnce([{ id: 'outbox-cr-1' }]); // outbox jobs

      mockCreditApplicationPort.getApplicationByOrderId.mockResolvedValueOnce({
        applicationId: 'app-cr-idem',
        orderId: 'ord-credit-idem',
        status: 'PENDING_EVALUATION',
        requestedAmount: { amountMinor: 25000, currency: 'GTQ' },
        repaymentPeriodDays: 30,
        createdAt: new Date().toISOString(),
        publicReasonCodes: [],
      });

      const result = await service.processCheckout(
        sampleUser,
        creditCheckoutDto,
        sampleContext,
      );

      expect(result.paymentMode).toBe('CREDIT_30_DAYS');
      expect(result.order.status).toBe('CREDIT_PENDING');
      expect(result.creditApplication?.applicationId).toBe('app-cr-idem');
      expect(mockQueryRunner.startTransaction).not.toHaveBeenCalled();
    });

    it('switches an order from CREDIT_PENDING to PENDING_PAYMENT via switchToPayklik', async () => {
      mockDataSource.query
        .mockResolvedValueOnce([
          {
            id: 'ord-to-switch',
            order_number: 'ORD-SW-1',
            customer_id: 'cust-123',
            channel: 'WEB',
            reservation_id: 'res-1',
            total_amount: '250.00',
            total_currency: 'GTQ',
            status: 'CREDIT_PENDING',
            created_at: new Date(),
            updated_at: new Date(),
          },
        ]) // getOrderDtoById
        .mockResolvedValueOnce([]) // items
        .mockResolvedValueOnce([]); // history

      mockOrdersService.transitionOrderStatus.mockResolvedValueOnce({
        id: 'ord-to-switch',
        status: 'PENDING_PAYMENT',
      });

      const switched = await service.switchToPayklik(
        'ord-to-switch',
        sampleUser,
        sampleContext,
      );

      expect(switched.status).toBe('PENDING_PAYMENT');
      expect(mockOrdersService.transitionOrderStatus).toHaveBeenCalledWith(
        'ord-to-switch',
        'PENDING_PAYMENT',
        sampleContext,
        expect.stringContaining('PayKlik'),
      );
    });

    it('rejects switchToPayklik if the order is not in CREDIT_PENDING', async () => {
      mockDataSource.query
        .mockResolvedValueOnce([
          {
            id: 'ord-already-paid',
            order_number: 'ORD-PAID-1',
            customer_id: 'cust-123',
            channel: 'WEB',
            reservation_id: 'res-1',
            total_amount: '250.00',
            total_currency: 'GTQ',
            status: 'PAID',
            created_at: new Date(),
            updated_at: new Date(),
          },
        ]) // getOrderDtoById
        .mockResolvedValueOnce([]) // items
        .mockResolvedValueOnce([]); // history

      await expect(
        service.switchToPayklik('ord-already-paid', sampleUser, sampleContext),
      ).rejects.toThrow(BadRequestException);

      expect(mockOrdersService.transitionOrderStatus).not.toHaveBeenCalled();
    });

    it('evaluates credit eligibility for the current cart', async () => {
      const eligibility = await service.checkCreditEligibility(sampleUser, 'WEB');

      expect(eligibility.status).toBe('ELIGIBLE');
      expect(mockCreditEligibilityPort.evaluateEligibility).toHaveBeenCalledTimes(1);
    });
  });

  describe('Reserva enviada en el cuerpo (SGO3-14, T1.3)', () => {
    const OWN_RESERVATION = '11111111-1111-4111-8111-111111111111';
    const withReservation = (reservationId: string): CreateCheckoutDto => ({
      ...sampleDeliveryDto,
      reservationId,
    });
    const reservationRow = (overrides: Record<string, unknown> = {}) => ({
      customer_id: 'cust-123',
      status: 'ACTIVE',
      expires_at: new Date(Date.now() + 600_000),
      ...overrides,
    });

    /** Respuestas SQL fuera de la transacción: idempotencia, reserva y orden creada. */
    function mockQueries(reservation: unknown[]) {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('"inventory"."reservations"')) return reservation;
        if (sql.includes('orders"."orders" WHERE "id" = $1')) return [mockOrderRow];
        if (sql.includes('orders"."order_items" WHERE "order_id" = $1')) {
          return [mockOrderItemRow];
        }
        if (sql.includes('orders"."order_status_history" WHERE "order_id" = $1')) {
          return [mockHistoryRow];
        }
        return [];
      });
    }

    it.each([
      ['de otro cliente', [reservationRow({ customer_id: 'otro-cliente' })]],
      ['inexistente', []],
      ['RELEASED', [reservationRow({ status: 'RELEASED' })]],
      ['CONSUMED', [reservationRow({ status: 'CONSUMED' })]],
      ['ACTIVE pero vencida', [reservationRow({ expires_at: new Date(Date.now() - 1000) })]],
    ])('rechaza con 409 una reserva %s sin crear la orden', async (_case, rows) => {
      mockQueries(rows);

      await expect(
        service.processCheckout(sampleUser, withReservation(OWN_RESERVATION), sampleContext),
      ).rejects.toThrow(ConflictException);

      expect(mockQueryRunner.startTransaction).not.toHaveBeenCalled();
      expect(mockReservationPort.consume).not.toHaveBeenCalled();
    });

    it('rechaza con 409 un reservationId que no es UUID, sin consultarlo', async () => {
      mockQueries([]);

      await expect(
        service.processCheckout(sampleUser, withReservation('no-es-un-uuid'), sampleContext),
      ).rejects.toThrow(ConflictException);

      expect(
        mockDataSource.query.mock.calls.some(([sql]) =>
          String(sql).includes('"inventory"."reservations"'),
        ),
      ).toBe(false);
      expect(mockQueryRunner.startTransaction).not.toHaveBeenCalled();
    });

    it('acepta la reserva propia ACTIVE y la consume antes de confirmar la orden', async () => {
      mockQueries([reservationRow()]);
      const lifecycle: string[] = [];
      mockReservationPort.consume.mockImplementation(async () => {
        lifecycle.push('consume');
      });
      mockQueryRunner.commitTransaction.mockImplementation(async () => {
        lifecycle.push('commit');
      });

      await service.processCheckout(sampleUser, withReservation(OWN_RESERVATION), sampleContext);

      expect(mockReservationPort.reserve).not.toHaveBeenCalled();
      expect(mockReservationPort.consume).toHaveBeenCalledWith(OWN_RESERVATION, sampleContext);
      expect(lifecycle).toEqual(['consume', 'commit']);
    });

    it('si consume falla, revierte la orden y propaga el error', async () => {
      mockQueries([]);
      mockReservationPort.consume.mockRejectedValueOnce(
        new ConflictException('La reserva ya expiró y no puede consumirse (RESERVATION_EXPIRED).'),
      );

      await expect(
        service.processCheckout(sampleUser, sampleDeliveryDto, sampleContext),
      ).rejects.toThrow(ConflictException);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(mockCartService.clearCart).not.toHaveBeenCalled();
    });
  });

  describe('Consulta de la solicitud de crédito por su dueño (SGO3-14, H-02)', () => {
    // Cliente con perfil: la orden y la solicitud guardan users.id.
    const profileUser: AuthUserContext = {
      ...sampleUser,
      id: 'user-9',
      customerId: 'cust-profile-9',
    };

    function mockOrder(customerId: string) {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('orders"."orders" WHERE "id" = $1')) {
          return [{ ...mockOrderRow, customer_id: customerId, status: 'CREDIT_PENDING' }];
        }
        return [];
      });
    }

    it('busca la solicitud con el users.id del dueño, no con su customers.id', async () => {
      mockOrder('user-9');

      await service.getCreditApplication('order-uuid-1', profileUser);

      expect(mockCreditApplicationPort.getApplicationByOrderId).toHaveBeenCalledWith(
        'order-uuid-1',
        'user-9',
      );
    });

    it('otro cliente sigue recibiendo 403 sin consultar la solicitud', async () => {
      mockOrder('user-9');

      await expect(
        service.getCreditApplication('order-uuid-1', sampleUser),
      ).rejects.toThrow('No tienes permiso');
      expect(mockCreditApplicationPort.getApplicationByOrderId).not.toHaveBeenCalled();
    });
  });

  describe('Llave de idempotencia y logs (SGO3-14, T1.4 y T1.6)', () => {
    /** La llave ya existe: responde la orden guardada con su entrega e historial. */
    function mockExistingOrder(orderRow: Record<string, unknown>) {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('orders"."orders" WHERE "idempotency_key"')) return [orderRow];
        if (sql.includes('orders"."orders" WHERE "id" = $1')) return [orderRow];
        if (sql.includes('orders"."order_items" WHERE "order_id" = $1')) {
          return [mockOrderItemRow];
        }
        if (sql.includes('orders"."order_status_history" WHERE "order_id" = $1')) {
          return [mockHistoryRow];
        }
        if (sql.includes('orders"."order_deliveries" WHERE "order_id" = $1')) {
          return [mockDeliveryRow];
        }
        if (sql.includes('integration"."outbox_jobs"')) return [{ id: 'outbox-msg-1' }];
        return [];
      });
    }

    it('la llave de la orden de otro cliente responde 409 sin datos de esa orden', async () => {
      mockExistingOrder({ ...mockOrderRow, customer_id: 'otro-cliente' });

      const error = await service
        .processCheckout(sampleUser, sampleDeliveryDto, sampleContext)
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ConflictException);
      const body = JSON.stringify((error as ConflictException).getResponse());
      for (const leaked of ['order-uuid-1', 'Carlos Martinez', '5555-1234', 'Zona 10']) {
        expect(body).not.toContain(leaked);
      }
      expect(
        mockDataSource.query.mock.calls.some(([sql]) =>
          String(sql).includes('order_deliveries'),
        ),
      ).toBe(false);
      expect(mockQueryRunner.startTransaction).not.toHaveBeenCalled();
      expect(mockCreditApplicationPort.getApplicationByOrderId).not.toHaveBeenCalled();
    });

    it.each([
      ['otra modalidad de pago', { ...sampleDeliveryDto, paymentMode: 'CREDIT_30_DAYS' as const }],
      [
        'otra entrega',
        { ...sampleDeliveryDto, delivery: { ...sampleDeliveryDto.delivery, addressLine: 'Otra dirección' } },
      ],
      ['otra reserva', { ...sampleDeliveryDto, reservationId: 'res-distinta' }],
    ])('el mismo cliente con la misma llave y %s recibe 409', async (_case, dto) => {
      mockExistingOrder(mockOrderRow);

      await expect(service.processCheckout(sampleUser, dto, sampleContext)).rejects.toThrow(
        ConflictException,
      );
      expect(mockQueryRunner.startTransaction).not.toHaveBeenCalled();
    });

    it('si la solicitud de crédito falla, el log no incluye el mensaje de la BD', async () => {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('orders"."orders" WHERE "id" = $1')) {
          return [{ ...mockOrderRow, status: 'CREDIT_PENDING' }];
        }
        return [];
      });
      mockCreditApplicationPort.createApplication.mockRejectedValueOnce(
        Object.assign(new Error('insert violates foreign key: Key (customer_id)=(cust-123)'), {
          code: '23503',
        }),
      );
      const logError = vi
        .spyOn((service as unknown as { logger: { error: (msg: string) => void } }).logger, 'error')
        .mockImplementation(() => undefined);

      await service.processCheckout(
        sampleUser,
        { ...sampleDeliveryDto, paymentMode: 'CREDIT_30_DAYS' },
        sampleContext,
      );

      expect(logError).toHaveBeenCalledTimes(1);
      const message = String(logError.mock.calls[0][0]);
      expect(message).toContain('23503');
      expect(message).toContain(sampleContext.correlationId);
      expect(message).not.toContain('Key (customer_id)');
    });
  });
});
