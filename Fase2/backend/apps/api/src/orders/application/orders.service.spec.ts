import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { OutboxService } from '@sgo/outbox';
import type { AuthUserContext, CartDto, CartSnapshot } from '@sgo/contracts';
import { OrdersService } from './orders.service.js';
import {
  canTransitionOrder,
  assertValidOrderTransition,
} from '../domain/order-state-machine.js';

describe('OrdersService and OrderStateMachine', () => {
  let service: OrdersService;
  let mockDataSource: {
    query: ReturnType<typeof vi.fn>;
    createQueryRunner: ReturnType<typeof vi.fn>;
  };
  let mockQueryRunner: {
    connect: ReturnType<typeof vi.fn>;
    startTransaction: ReturnType<typeof vi.fn>;
    commitTransaction: ReturnType<typeof vi.fn>;
    rollbackTransaction: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
     manager: {
       queryRunner: { isTransactionActive: boolean };
       query: ReturnType<typeof vi.fn>;
     };
  };
  let mockCartService: {
    getOrCreateCart: ReturnType<typeof vi.fn>;
    clearCart: ReturnType<typeof vi.fn>;
  };
  let mockOutboxService: {
    enqueue: ReturnType<typeof vi.fn>;
  };

  const sampleSnapshot: CartSnapshot = {
    cartId: 'cart-1',
    customerId: 'cust-123',
    channel: 'WEB',
    version: 1,
    capturedAt: new Date().toISOString(),
    total: { amountMinor: 25000, currency: 'GTQ' },
    items: [
      {
        product: {
          productId: 'prod-1',
          skuId: 'sku-1',
          sku: 'SKU-001',
          name: 'Televisor 55 Pulgadas 4K',
          unitPrice: { amountMinor: 25000, currency: 'GTQ' },
          attributes: { marca: 'Sony' },
        },
        quantity: 1,
        subtotal: { amountMinor: 25000, currency: 'GTQ' },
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
        productName: 'Televisor 55 Pulgadas 4K',
        productSlug: 'televisor-55',
        attributes: { marca: 'Sony' },
        unitPrice: { amount: 250, formatted: 'GTQ 250.00', currency: 'GTQ' },
        quantity: 1,
        subtotal: { amount: 250, formatted: 'GTQ 250.00', currency: 'GTQ' },
      },
    ],
    subtotal: { amount: 250, formatted: 'GTQ 250.00', currency: 'GTQ' },
    total: { amount: 250, formatted: 'GTQ 250.00', currency: 'GTQ' },
    totalItems: 1,
    snapshot: sampleSnapshot,
    updatedAt: new Date().toISOString(),
  };

  const mockOrderRow = {
    id: 'order-123',
    order_number: 'ORD-20260920-ABCD12',
    customer_id: 'cust-123',
    channel: 'WEB',
    reservation_id: 'res-999',
    total_amount: '250.00',
    total_currency: 'GTQ',
    status: 'PENDING_PAYMENT',
    idempotency_key: 'idem-key-1',
    created_at: new Date('2026-09-20T10:00:00Z'),
    updated_at: new Date('2026-09-20T10:00:00Z'),
  };

  const mockOrderItemRow = {
    id: 'order-item-1',
    order_id: 'order-123',
    sku_id: 'sku-1',
    sku: 'SKU-001',
    product_name: 'Televisor 55 Pulgadas 4K',
    quantity: 1,
    unit_price_amount: '250.00',
    unit_price_currency: 'GTQ',
    subtotal_amount: '250.00',
    subtotal_currency: 'GTQ',
    attributes: { marca: 'Sony' },
    created_at: new Date('2026-09-20T10:00:00Z'),
  };

  const mockHistoryRow = {
    id: 'hist-1',
    order_id: 'order-123',
    previous_status: null,
    new_status: 'PENDING_PAYMENT',
    actor_id: 'cust-123',
    actor_role: 'CUSTOMER',
    reason: 'Creación de orden desde carrito omnicanal',
    correlation_id: 'corr-1',
    created_at: new Date('2026-09-20T10:00:00Z'),
  };

  beforeEach(() => {
    mockQueryRunner = {
      connect: vi.fn().mockResolvedValue(undefined),
      startTransaction: vi.fn().mockResolvedValue(undefined),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      rollbackTransaction: vi.fn().mockResolvedValue(undefined),
      release: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue([]),
      manager: {
        queryRunner: { isTransactionActive: true },
        query: vi.fn((sql: string, parameters?: unknown[]) =>
          (
            mockQueryRunner.query as unknown as (
              query: string,
              values?: unknown[],
            ) => Promise<unknown>
          )(sql, parameters),
        ),
      },
    };

    mockDataSource = {
      query: vi.fn(),
      createQueryRunner: vi.fn().mockReturnValue(mockQueryRunner),
    };

    mockCartService = {
      getOrCreateCart: vi.fn().mockResolvedValue(sampleCartDto),
      clearCart: vi.fn().mockResolvedValue(undefined),
    };
    mockOutboxService = {
      enqueue: vi.fn().mockResolvedValue('notification-job-1'),
    };

    service = new OrdersService(
      mockDataSource as unknown as DataSource,
      mockCartService as any,
      mockOutboxService as unknown as OutboxService,
    );
  });

  describe('Order State Machine', () => {
    it('allows valid state transitions', () => {
      expect(canTransitionOrder('PENDING_PAYMENT', 'PAID')).toBe(true);
      expect(canTransitionOrder('PENDING_PAYMENT', 'PAYMENT_UNKNOWN')).toBe(
        true,
      );
      expect(canTransitionOrder('PENDING_PAYMENT', 'CANCELED')).toBe(true);
      expect(canTransitionOrder('PAID', 'PENDING_FISCAL')).toBe(true);
      expect(canTransitionOrder('PENDING_FISCAL', 'CONFIRMED')).toBe(true);
      expect(canTransitionOrder('CONFIRMED', 'PREPARING')).toBe(true);
      expect(canTransitionOrder('PREPARING', 'IN_TRANSIT')).toBe(true);
      expect(canTransitionOrder('IN_TRANSIT', 'DELIVERED')).toBe(true);
      expect(canTransitionOrder('DELIVERED', 'REFUNDED')).toBe(true);
    });

    it('rejects invalid state transitions with BadRequestException', () => {
      expect(canTransitionOrder('PENDING_PAYMENT', 'DELIVERED')).toBe(false);
      expect(canTransitionOrder('CANCELED', 'PAID')).toBe(false);
      expect(canTransitionOrder('REFUNDED', 'CONFIRMED')).toBe(false);

      expect(() => {
        assertValidOrderTransition('PENDING_PAYMENT', 'DELIVERED');
      }).toThrow(BadRequestException);

      expect(() => {
        assertValidOrderTransition('CANCELED', 'PAID');
      }).toThrow(BadRequestException);
    });
  });

  describe('createOrder', () => {
    it('creates an order with immutable item snapshots and initial history', async () => {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (
          sql.includes(
            'SELECT * FROM "orders"."orders" WHERE "idempotency_key"',
          )
        ) {
          return [];
        }
        if (sql.includes('SELECT * FROM "orders"."orders"')) {
          return [mockOrderRow];
        }
        if (sql.includes('SELECT * FROM "orders"."order_items"')) {
          return [mockOrderItemRow];
        }
        if (sql.includes('SELECT * FROM "orders"."order_status_history"')) {
          return [mockHistoryRow];
        }
        return [];
      });

      const order = await service.createOrder(
        'cust-123',
        'WEB',
        { cartId: 'cart-1', reservationId: 'res-999' },
        {
          correlationId: 'corr-1',
          idempotencyKey: 'idem-1',
          actorId: 'cust-123',
        },
      );

      expect(mockQueryRunner.startTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      expect(mockCartService.clearCart).toHaveBeenCalledWith('cust-123', 'WEB');
      expect(order.orderNumber).toBe(mockOrderRow.order_number);
      expect(order.status).toBe('PENDING_PAYMENT');
      expect(order.items).toHaveLength(1);
      expect(order.items[0].productName).toBe('Televisor 55 Pulgadas 4K');
      expect(order.items[0].unitPrice.amountMinor).toBe(25000);
      expect(order.history).toHaveLength(1);
    });

    it('returns existing order when idempotency key matches (idempotency)', async () => {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (
          sql.includes(
            'SELECT * FROM "orders"."orders" WHERE "idempotency_key"',
          )
        ) {
          return [mockOrderRow];
        }
        if (sql.includes('SELECT * FROM "orders"."orders"') && !sql.includes('idempotency_key')) {
          return [mockOrderRow];
        }
        if (sql.includes('SELECT * FROM "orders"."order_items"')) {
          return [mockOrderItemRow];
        }
        if (sql.includes('SELECT * FROM "orders"."order_status_history"')) {
          return [mockHistoryRow];
        }
        return [];
      });

      const order = await service.createOrder(
        'cust-123',
        'WEB',
        { cartId: 'cart-1' },
        { correlationId: 'corr-1', idempotencyKey: 'idem-key-1' },
      );

      expect(mockQueryRunner.startTransaction).not.toHaveBeenCalled();
      expect(order.id).toBe('order-123');
      expect(order.orderNumber).toBe(mockOrderRow.order_number);
    });

    it('throws BadRequestException if cart is empty', async () => {
      mockCartService.getOrCreateCart.mockResolvedValueOnce({
        ...sampleCartDto,
        items: [],
        snapshot: { ...sampleSnapshot, items: [] },
      });

      await expect(
        service.createOrder(
          'cust-123',
          'WEB',
          { cartId: 'cart-1' },
          { correlationId: 'c-1' },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('transitionOrderStatus', () => {
    it('enqueues the notification in the same transaction as the status change', async () => {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM "orders"."orders"')) {
          return [mockOrderRow];
        }
        if (sql.includes('SELECT * FROM "orders"."order_items"')) {
          return [mockOrderItemRow];
        }
        if (sql.includes('SELECT * FROM "orders"."order_status_history"')) {
          return [mockHistoryRow];
        }
        return [];
      });
      mockQueryRunner.query.mockImplementation(async (sql: string) =>
        sql.includes('UPDATE "orders"."orders"')
          ? [{ id: mockOrderRow.id }]
          : [],
      );

      await service.transitionOrderStatus(mockOrderRow.id, 'PAID', {
        correlationId: 'corr-status-1',
        actorId: 'system',
      });

      expect(mockOutboxService.enqueue).toHaveBeenCalledTimes(2);
      const [manager, job] = mockOutboxService.enqueue.mock.calls[0];
      expect(manager).toBe(mockQueryRunner.manager);
      expect(job).toMatchObject({
        jobType: 'notifications.order-status.v1',
        aggregateType: 'ORDER',
        aggregateId: mockOrderRow.id,
        payloadVersion: 1,
        correlationId: 'corr-status-1',
        payload: {
          orderId: mockOrderRow.id,
          userId: mockOrderRow.customer_id,
          orderNumber: mockOrderRow.order_number,
          previousStatus: 'PENDING_PAYMENT',
          newStatus: 'PAID',
        },
      });
      const [, invoiceJob] = mockOutboxService.enqueue.mock.calls[1];
      expect(invoiceJob.jobType).toBe('billing.invoice.generation.requested');
      expect(job.deduplicationKey).toMatch(/^order-status-history:/);
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });

    it('does not enqueue an event when a concurrent transition made the snapshot stale', async () => {
      mockDataSource.query.mockResolvedValue([mockOrderRow]);
      mockQueryRunner.query.mockResolvedValueOnce([]);

      await expect(
        service.transitionOrderStatus(mockOrderRow.id, 'PAID', {
          correlationId: 'corr-status-2',
        }),
      ).rejects.toThrow(ConflictException);

      expect(mockOutboxService.enqueue).not.toHaveBeenCalled();
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
    });

    it('reuses an external transaction manager for the state update and Outbox', async () => {
      let orderReads = 0;
      mockQueryRunner.manager.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM "orders"."orders"')) {
          return [
            {
              ...mockOrderRow,
              status: orderReads++ === 0 ? 'CONFIRMED' : 'PREPARING',
            },
          ];
        }
        if (sql.includes('SELECT * FROM "orders"."order_items"')) {
          return [mockOrderItemRow];
        }
        if (sql.includes('SELECT * FROM "orders"."order_status_history"')) {
          return [mockHistoryRow];
        }
        if (sql.includes('UPDATE "orders"."orders"')) {
          return [{ id: mockOrderRow.id }];
        }
        return [];
      });

      await service.transitionOrderStatus(
        mockOrderRow.id,
        'PREPARING',
        { correlationId: 'corr-shipment-1', actorId: 'SYSTEM' },
        'Avance logístico',
        mockQueryRunner.manager as never,
      );

      expect(mockDataSource.createQueryRunner).not.toHaveBeenCalled();
      expect(mockQueryRunner.manager.query).toHaveBeenCalled();
      expect(mockOutboxService.enqueue).toHaveBeenCalledWith(
        mockQueryRunner.manager,
        expect.objectContaining({
          jobType: 'notifications.order-status.v1',
          correlationId: 'corr-shipment-1',
        }),
      );
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
    });
  });

  describe('getOrderById permissions', () => {
    const customerUser: AuthUserContext = {
      id: 'cust-123',
      email: 'client@megastore.com',
      fullName: 'Cliente MegaStore',
      roles: ['CLIENT'],
      channel: 'WEB',
    };

    const intruderUser: AuthUserContext = {
      id: 'other-cust-999',
      email: 'intruder@megastore.com',
      fullName: 'Otro Cliente',
      roles: ['CLIENT'],
      channel: 'WEB',
    };

    const callCenterUser: AuthUserContext = {
      id: 'agent-456',
      email: 'atencion@megastore.com',
      fullName: 'Agente Soporte',
      roles: ['CALL_CENTER'],
      channel: 'CALL_CENTER',
    };

    it('allows owner customer to view their order', async () => {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM "orders"."orders"'))
          return [mockOrderRow];
        if (sql.includes('SELECT * FROM "orders"."order_items"'))
          return [mockOrderItemRow];
        if (sql.includes('SELECT * FROM "orders"."order_status_history"'))
          return [mockHistoryRow];
        return [];
      });

      const order = await service.getOrderById('order-123', customerUser);
      expect(order.id).toBe('order-123');
    });

    it('forbids another customer from accessing the order', async () => {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM "orders"."orders"'))
          return [mockOrderRow];
        if (sql.includes('SELECT * FROM "orders"."order_items"'))
          return [mockOrderItemRow];
        if (sql.includes('SELECT * FROM "orders"."order_status_history"'))
          return [mockHistoryRow];
        return [];
      });

      await expect(
        service.getOrderById('order-123', intruderUser),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows CALL_CENTER agent to view any customer order', async () => {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM "orders"."orders"'))
          return [mockOrderRow];
        if (sql.includes('SELECT * FROM "orders"."order_items"'))
          return [mockOrderItemRow];
        if (sql.includes('SELECT * FROM "orders"."order_status_history"'))
          return [mockHistoryRow];
        return [];
      });

      const order = await service.getOrderById('order-123', callCenterUser);
      expect(order.id).toBe('order-123');
    });
  });

  describe('getOrderStatus SLA (< 5 seconds)', () => {
    it('returns indexed lightweight status quickly', async () => {
      mockDataSource.query.mockImplementation(async (sql: string) => {
        if (
          sql.includes('SELECT "id", "order_number", "customer_id", "status"')
        ) {
          return [
            {
              id: 'order-123',
              order_number: 'ORD-20260920-ABCD12',
              customer_id: 'cust-123',
              status: 'CONFIRMED',
              updated_at: new Date('2026-09-20T10:05:00Z'),
            },
          ];
        }
        if (sql.includes('SELECT "new_status", "created_at"')) {
          return [
            {
              new_status: 'PENDING_PAYMENT',
              created_at: new Date('2026-09-20T10:00:00Z'),
              reason: null,
            },
            {
              new_status: 'PAID',
              created_at: new Date('2026-09-20T10:02:00Z'),
              reason: 'Pago aprobado',
            },
            {
              new_status: 'CONFIRMED',
              created_at: new Date('2026-09-20T10:05:00Z'),
              reason: 'Factura SAT autorizada',
            },
          ];
        }
        return [];
      });

      const start = Date.now();
      const statusDto = await service.getOrderStatus('order-123', {
        id: 'cust-123',
        email: 'client@megastore.com',
        fullName: 'Cliente MegaStore',
        roles: ['CLIENT'],
        channel: 'WEB',
      });
      const durationMs = Date.now() - start;

      expect(durationMs).toBeLessThan(5000);
      expect(statusDto.status).toBe('CONFIRMED');
      expect(statusDto.timeline).toHaveLength(3);
      expect(statusDto.timeline[2].status).toBe('CONFIRMED');
    });
  });
});
