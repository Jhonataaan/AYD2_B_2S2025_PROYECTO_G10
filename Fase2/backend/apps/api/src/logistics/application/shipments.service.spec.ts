import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { ShipmentsService } from './shipments.service.js';
import type { ShipmentOriginResolverService } from './shipment-origin-resolver.service.js';
import type { LogiExpressHttpAdapter } from '../infrastructure/adapters/logiexpress-http.adapter.js';

describe('ShipmentsService', () => {
  let service: ShipmentsService;
  let mockDataSource: { query: ReturnType<typeof vi.fn>; createQueryRunner: ReturnType<typeof vi.fn> };
  let mockQueryRunner: {
    connect: ReturnType<typeof vi.fn>;
    startTransaction: ReturnType<typeof vi.fn>;
    commitTransaction: ReturnType<typeof vi.fn>;
    rollbackTransaction: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
    manager: { query: ReturnType<typeof vi.fn> };
  };
  let mockOriginResolver: { resolveOrigin: ReturnType<typeof vi.fn> };
  let mockLogiexpressAdapter: { validateWebhook: ReturnType<typeof vi.fn> };
  let mockOrders: { transitionOrderStatus: ReturnType<typeof vi.fn> };
  let mockOutboxService: { enqueue: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockQueryRunner = {
      connect: vi.fn().mockResolvedValue(undefined),
      startTransaction: vi.fn().mockResolvedValue(undefined),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      rollbackTransaction: vi.fn().mockResolvedValue(undefined),
      release: vi.fn().mockResolvedValue(undefined),
      query: vi.fn(),
      manager: { query: vi.fn() },
    };

    mockDataSource = {
      query: vi.fn(),
      createQueryRunner: vi.fn().mockReturnValue(mockQueryRunner),
    };

    mockOriginResolver = {
      resolveOrigin: vi.fn().mockResolvedValue({
        originLocationId: 'DC-01',
        originLocationName: 'Centro de Distribución Central',
        audit: { method: 'DELIVERY', score: 100 },
      }),
    };

    mockLogiexpressAdapter = {
      validateWebhook: vi.fn().mockReturnValue(true),
    };
    mockOrders = {
      transitionOrderStatus: vi.fn().mockResolvedValue(undefined),
    };
    mockOutboxService = {
      enqueue: vi.fn().mockResolvedValue('notification-job-1'),
    };

    service = new ShipmentsService(
      mockDataSource as unknown as DataSource,
      mockOriginResolver as unknown as ShipmentOriginResolverService,
      mockLogiexpressAdapter as unknown as LogiExpressHttpAdapter,
      mockOrders as never,
      mockOutboxService as never,
    );
  });

  describe('createShipmentForOrder', () => {
    it('throws ConflictException if payment is not APPROVED or invoice is not CERTIFIED', async () => {
      // 1. Order exists
      mockQueryRunner.query
        .mockResolvedValueOnce([
          { id: 'order-1', status: 'PENDING_FISCAL', delivery_type: 'HOME_DELIVERY' },
        ])
        // 2. Existing shipments empty
        .mockResolvedValueOnce([])
        // 3. Payment approved
        .mockResolvedValueOnce([{ id: 'pay-1', status: 'APPROVED' }])
        // 4. Invoice PENDING (not CERTIFIED)
        .mockResolvedValueOnce([{ id: 'inv-1', status: 'PENDING' }]);

      await expect(service.createShipmentForOrder('order-1')).rejects.toThrow(
        ConflictException,
      );
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
    });

    it('creates shipment in GUIDE_PENDING and enqueues Outbox job when payment APPROVED and invoice CERTIFIED', async () => {
      // 1. Order exists
      mockQueryRunner.query
        .mockResolvedValueOnce([
          {
            id: 'order-1',
            status: 'CONFIRMED',
            delivery_type: 'HOME_DELIVERY',
            street_address: '7a Avenida 12-34',
            city: 'Guatemala',
            department: 'Guatemala',
            contact_name: 'Juan Perez',
            contact_phone: '5551234',
          },
        ])
        // 2. Existing shipments empty
        .mockResolvedValueOnce([])
        // 3. Payment approved
        .mockResolvedValueOnce([{ id: 'pay-1', status: 'APPROVED' }])
        // 4. Invoice CERTIFIED
        .mockResolvedValueOnce([{ id: 'inv-1', status: 'CERTIFIED' }])
        // 5. Order items
        .mockResolvedValueOnce([
          { id: 'item-1', sku_id: 'sku-1', sku_code: 'LAP-001', quantity: 2 },
        ])
        // 6. Insert shipment
        .mockResolvedValueOnce(undefined)
        // 7. Insert shipment_items
        .mockResolvedValueOnce(undefined)
        // 8. Insert tracking_events
        .mockResolvedValueOnce(undefined)
        // 9. Insert outbox_jobs
        .mockResolvedValueOnce(undefined);

      // getShipmentById query mocking
      vi.spyOn(service, 'getShipmentById').mockResolvedValueOnce({
        id: 'ship-1',
        orderId: 'order-1',
        status: 'GUIDE_PENDING',
        originLocationId: 'DC-01',
      } as any);

      const result = await service.createShipmentForOrder('order-1');

      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      expect(result.id).toBe('ship-1');
      expect(result.status).toBe('GUIDE_PENDING');
    });

    it('handles PICKUP method by assigning store code directly without outbox guide', async () => {
      mockQueryRunner.query
        .mockResolvedValueOnce([
          {
            id: 'order-pickup',
            status: 'CONFIRMED',
            delivery_type: 'STORE_PICKUP',
            store_id: 'STORE-05',
          },
        ])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: 'pay-1', status: 'APPROVED' }])
        .mockResolvedValueOnce([{ id: 'inv-1', status: 'CERTIFIED' }])
        .mockResolvedValueOnce([
          { id: 'item-1', sku_id: 'sku-1', sku_code: 'LAP-001', quantity: 1 },
        ])
        .mockResolvedValueOnce(undefined) // insert shipment
        .mockResolvedValueOnce(undefined) // insert items
        .mockResolvedValueOnce(undefined) // insert tracking event
        .mockResolvedValueOnce(undefined); // update pickup code

      vi.spyOn(service, 'getShipmentById').mockResolvedValueOnce({
        id: 'ship-pickup',
        orderId: 'order-pickup',
        status: 'PREPARING',
        trackingNumber: 'PICKUP-ORDER-PI',
      } as any);

      const result = await service.createShipmentForOrder('order-pickup');

      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      expect(result.trackingNumber).toContain('PICKUP');
    });
  });

  describe('handleWebhook', () => {
    it('throws UnauthorizedException if HMAC signature is invalid', async () => {
      mockLogiexpressAdapter.validateWebhook.mockReturnValueOnce(false);

      await expect(
        service.handleWebhook(
          { eventId: 'evt-1', status: 'IN_TRANSIT', timestamp: new Date().toISOString() },
          'invalid-sig',
          'raw-body',
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('deduplicates events by eventId without duplicating state changes', async () => {
      // Event already exists
      mockQueryRunner.query.mockResolvedValueOnce([
        { id: 'evt-1', shipment_id: 'ship-1', status: 'IN_TRANSIT' },
      ]);

      const result = await service.handleWebhook(
        { eventId: 'evt-dup', status: 'IN_TRANSIT', timestamp: new Date().toISOString() },
        'valid-sig',
        'raw-body',
      );

      expect(result.deduplicated).toBe(true);
      expect(result.message).toContain('ya procesado');
    });

    it('processes IN_TRANSIT and DELIVERED webhooks correctly', async () => {
      // 1. Deduplication check: not found
      mockQueryRunner.query.mockResolvedValueOnce([])
        // 2. Encontrar el envío
        .mockResolvedValueOnce([{ id: 'ship-1', order_id: 'ord-1', status: 'PREPARING' }])
        // 3. Actualizar envío e insertar tracking
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined);
      mockQueryRunner.manager.query.mockResolvedValueOnce([{ status: 'PREPARING' }]);

      const result = await service.handleWebhook(
        {
          eventId: 'evt-transit-1',
          trackingId: 'LOGI-123456',
          status: 'IN_TRANSIT',
          timestamp: new Date().toISOString(),
        },
        'valid-sig',
        'raw-body',
      );

      expect(result.processed).toBe(true);
      expect(result.newStatus).toBe('IN_TRANSIT');
      expect(mockOrders.transitionOrderStatus).toHaveBeenCalledWith(
        'ord-1',
        'IN_TRANSIT',
        expect.objectContaining({ actorId: 'SYSTEM', correlationId: 'logiexpress:evt-transit-1' }),
        expect.stringContaining('LogiExpress'),
        mockQueryRunner.manager,
      );
    });

    it('revierte el webhook completo si falla la transición transaccional de la orden', async () => {
      mockQueryRunner.query
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          { id: 'ship-1', order_id: 'ord-1', status: 'PREPARING' },
        ]);
      mockQueryRunner.manager.query.mockResolvedValueOnce([
        { status: 'PREPARING' },
      ]);
      mockOrders.transitionOrderStatus.mockRejectedValueOnce(
        new Error('Fallo de persistencia Outbox'),
      );

      await expect(
        service.handleWebhook(
          {
            eventId: 'evt-transit-failure',
            trackingId: 'LOGI-123456',
            status: 'IN_TRANSIT',
            timestamp: new Date().toISOString(),
          },
          'valid-sig',
          'raw-body',
        ),
      ).rejects.toThrow('Fallo de persistencia Outbox');

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(mockQueryRunner.query).toHaveBeenCalledTimes(2);
    });

    it('registra el camino faltante de la orden antes de marcarla DELIVERED', async () => {
      mockQueryRunner.query.mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: 'ship-1', order_id: 'ord-1', status: 'PREPARING' }])
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined);
      mockQueryRunner.manager.query.mockResolvedValueOnce([{ status: 'CONFIRMED' }]);

      await service.handleWebhook(
        {
          eventId: 'evt-delivered-1',
          trackingId: 'LOGI-123456',
          status: 'DELIVERED',
          timestamp: new Date().toISOString(),
        },
        'valid-sig',
        'raw-body',
      );

      expect(mockOrders.transitionOrderStatus.mock.calls.map((call) => call[1])).toEqual([
        'PREPARING',
        'IN_TRANSIT',
        'DELIVERED',
      ]);
    });

    it('encola una notificación allowlistada ante una incidencia del transportista', async () => {
      mockQueryRunner.query.mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          {
            id: '00000000-0000-4000-8000-000000000011',
            order_id: '00000000-0000-4000-8000-000000000012',
            status: 'IN_TRANSIT',
          },
        ])
        .mockResolvedValueOnce([
          {
            customer_id: '00000000-0000-4000-8000-000000000013',
            order_number: 'ORD-20260920-ABCD12',
          },
        ])
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined);

      await service.handleWebhook(
        {
          eventId: 'evt-incident-1',
          trackingId: 'LOGI-123456',
          status: 'INCIDENT',
          reason: 'detalle privado de la incidencia',
          timestamp: new Date().toISOString(),
        },
        'valid-sig',
        'raw-body',
      );

      expect(mockOutboxService.enqueue).toHaveBeenCalledWith(
        mockQueryRunner.manager,
        expect.objectContaining({
          jobType: 'notifications.shipment-incident.v1',
          aggregateType: 'SHIPMENT',
          aggregateId: '00000000-0000-4000-8000-000000000011',
          deduplicationKey: 'shipment-incident:evt-incident-1',
          payload: {
            shipmentId: '00000000-0000-4000-8000-000000000011',
            orderId: '00000000-0000-4000-8000-000000000012',
            userId: '00000000-0000-4000-8000-000000000013',
            orderNumber: 'ORD-20260920-ABCD12',
            status: 'INCIDENT',
          },
        }),
      );
    });

    it('prevents regression if a late webhook arrives after DELIVERED status', async () => {
      // 1. Deduplication: not found
      mockQueryRunner.query.mockResolvedValueOnce([])
        // 2. Find shipment: already DELIVERED
        .mockResolvedValueOnce([{ id: 'ship-1', order_id: 'ord-1', status: 'DELIVERED' }])
        // 3. Insert tracking event
        .mockResolvedValueOnce(undefined);

      const result = await service.handleWebhook(
        {
          eventId: 'evt-late-transit',
          trackingId: 'LOGI-123456',
          status: 'IN_TRANSIT',
          timestamp: new Date().toISOString(),
        },
        'valid-sig',
        'raw-body',
      );

      expect(result.processed).toBe(true);
      // Status should remain DELIVERED
      expect(result.newStatus).toBe('DELIVERED');
    });
  });
});
