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

    mockOutboxService = {
      enqueue: vi.fn().mockResolvedValue('outbox-job-1'),
    };

    service = new CheckoutService(
      mockDataSource as unknown as DataSource,
      mockCartService as any,
      mockReservationPort as any,
      mockPaymentPort as any,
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
      expect(mockOutboxService.enqueue).toHaveBeenCalledTimes(1);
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
});
