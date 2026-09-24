import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { DataSource } from 'typeorm';
import {
  INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
  type AuthUserContext,
  type OperationContext,
} from '@sgo/contracts';
import { IncidentsService } from './incidents.service.js';
import type { IncidentRepositoryPort } from './ports/incident-repository.port.js';
import type { PaymentUseCases } from '../../payments/application/ports/payment-use-cases.port.js';
import type { InventoryUseCases } from '../../inventory/application/ports/inventory-use-cases.port.js';
import {
  DeliveryChangeNotAllowedAfterShippingError,
  InvalidIncidentItemQuantityError,
  InvalidIncidentStatusTransitionError,
  OrderNotEligibleForIncidentError,
} from '../domain/incident.errors.js';

describe('IncidentsService', () => {
  let service: IncidentsService;
  let mockDataSource: {
    query: ReturnType<typeof vi.fn>;
    manager: { query: ReturnType<typeof vi.fn> };
    transaction: ReturnType<typeof vi.fn>;
  };
  let mockIncidentRepo: {
    create: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findByOrderId: ReturnType<typeof vi.fn>;
    findPaginated: ReturnType<typeof vi.fn>;
    updateStatus: ReturnType<typeof vi.fn>;
    getReturnedQuantityForOrderItem: ReturnType<typeof vi.fn>;
    countActiveIncidentsForOrder: ReturnType<typeof vi.fn>;
    linkInventoryMovementToItem: ReturnType<typeof vi.fn>;
    generateNextIncidentNumber: ReturnType<typeof vi.fn>;
  };
  let mockPaymentUseCases: {
    refundPayment: ReturnType<typeof vi.fn>;
    createPayment: ReturnType<typeof vi.fn>;
    listOrderPayments: ReturnType<typeof vi.fn>;
    getPayment: ReturnType<typeof vi.fn>;
  };
  let mockInventoryUseCases: {
    createMovement: ReturnType<typeof vi.fn>;
    listBalances: ReturnType<typeof vi.fn>;
    getSkuAvailability: ReturnType<typeof vi.fn>;
    listMovementsForSku: ReturnType<typeof vi.fn>;
  };
  let mockOutboxService: { enqueue: ReturnType<typeof vi.fn> };

  const clientUser: AuthUserContext = {
    id: 'user-client-1',
    email: 'cliente@megastore.com',
    fullName: 'Cliente de Prueba',
    roles: ['CLIENT'],
    channel: 'WEB',
  };

  const agentUser: AuthUserContext = {
    id: 'agent-1',
    email: 'atencion@megastore.com',
    fullName: 'Agente Soporte',
    roles: ['CALL_CENTER'],
    channel: 'CALL_CENTER',
  };

  const context: OperationContext = {
    correlationId: 'corr-test-123',
  };

  beforeEach(() => {
    const query = vi.fn();
    const manager = {
      query: vi.fn((sql: string, parameters?: unknown[]) =>
        query(sql, parameters),
      ),
    };
    mockDataSource = {
      query,
      manager,
      transaction: vi.fn((cb) => cb(manager)),
    };

    mockIncidentRepo = {
      create: vi.fn(),
      findById: vi.fn(),
      findByOrderId: vi.fn(),
      findPaginated: vi.fn(),
      updateStatus: vi.fn(),
      getReturnedQuantityForOrderItem: vi.fn().mockResolvedValue(0),
      countActiveIncidentsForOrder: vi.fn().mockResolvedValue(0),
      linkInventoryMovementToItem: vi.fn().mockResolvedValue(undefined),
      generateNextIncidentNumber: vi.fn().mockResolvedValue('INC-2026-00001'),
    };

    mockPaymentUseCases = {
      refundPayment: vi.fn().mockResolvedValue({ id: 'ref-pay-123' }),
      createPayment: vi.fn(),
      listOrderPayments: vi.fn(),
      getPayment: vi.fn(),
    };

    mockInventoryUseCases = {
      createMovement: vi.fn().mockResolvedValue({ id: 'mov-inv-123' }),
      listBalances: vi.fn(),
      getSkuAvailability: vi.fn(),
      listMovementsForSku: vi.fn(),
    };

    mockOutboxService = {
      enqueue: vi.fn().mockResolvedValue(undefined),
    };

    service = new IncidentsService(
      mockDataSource as unknown as DataSource,
      mockIncidentRepo as unknown as IncidentRepositoryPort,
      mockPaymentUseCases as unknown as PaymentUseCases,
      mockInventoryUseCases as unknown as InventoryUseCases,
      mockOutboxService as any,
    );
  });

  describe('createIncident', () => {
    it('crea exitosamente una devolución parcial con cálculo de monto a reembolsar y evento Outbox', async () => {
      mockDataSource.query
        .mockResolvedValueOnce([
          {
            id: 'ord-1',
            order_number: 'ORD-2026-00001',
            customer_id: clientUser.id,
            status: 'DELIVERED',
          },
        ]) // select order
        .mockResolvedValueOnce([
          {
            id: 'oi-1',
            order_id: 'ord-1',
            sku_id: 'sku-1',
            sku_code: 'SKU-001',
            product_name: 'Laptop Gamer',
            quantity: 2,
            unit_price_amount: '1000.00',
          },
        ]); // select order items

      mockIncidentRepo.create.mockResolvedValueOnce({
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        orderNumber: 'ORD-2026-00001',
        customerId: clientUser.id,
        type: 'RETURN',
        status: 'REPORTED',
        reason: 'Defecto en pantalla',
        refundAmount: 1000.0,
        refundCurrency: 'GTQ',
        items: [
          {
            id: 'item-1',
            incidentId: 'inc-1',
            orderItemId: 'oi-1',
            skuId: 'sku-1',
            skuCode: 'SKU-001',
            productName: 'Laptop Gamer',
            quantity: 1,
            unitPrice: 1000.0,
            subtotal: 1000.0,
            createdAt: new Date(),
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.createIncident(
        'ord-1',
        {
          type: 'RETURN',
          reason: 'Defecto en pantalla',
          items: [{ orderItemId: 'oi-1', quantity: 1 }],
        },
        clientUser,
        context,
      );

      expect(result.incidentNumber).toBe('INC-2026-00001');
      expect(result.status).toBe('REPORTED');
      expect(result.refundAmount).toBe(100000);
      expect(mockDataSource.manager.query.mock.calls[0]?.[0]).toContain(
        'FOR UPDATE',
      );
      expect(
        mockIncidentRepo.getReturnedQuantityForOrderItem,
      ).toHaveBeenCalledWith('oi-1', mockDataSource.manager);
      expect(
        mockIncidentRepo.generateNextIncidentNumber,
      ).toHaveBeenCalledWith(mockDataSource.manager);
      expect(mockOutboxService.enqueue).toHaveBeenCalledTimes(2);
      expect(mockOutboxService.enqueue.mock.calls[1]?.[0]).toBe(
        mockOutboxService.enqueue.mock.calls[0]?.[0],
      );
      expect(mockOutboxService.enqueue.mock.calls[1]?.[1]).toMatchObject({
        jobType: INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
        aggregateType: 'INCIDENT',
        aggregateId: 'inc-1',
        deduplicationKey: 'notification-incident-inc-1-REPORTED',
        payload: {
          incidentId: 'inc-1',
          userId: clientUser.id,
          orderId: 'ord-1',
          incidentNumber: 'INC-2026-00001',
          type: 'RETURN',
          status: 'REPORTED',
        },
      });
    });

    it('rechaza la creación si la orden no está en estado elegible (ej. PENDING_PAYMENT)', async () => {
      mockDataSource.query.mockResolvedValueOnce([
        {
          id: 'ord-1',
          customer_id: clientUser.id,
          status: 'PENDING_PAYMENT',
        },
      ]);

      await expect(
        service.createIncident(
          'ord-1',
          {
            type: 'RETURN',
            reason: 'Quiero devolverlo',
          },
          clientUser,
          context,
        ),
      ).rejects.toThrow(OrderNotEligibleForIncidentError);
    });

    it('rechaza la creación si la cantidad solicitada supera la cantidad comprada o ya devuelta', async () => {
      mockDataSource.query
        .mockResolvedValueOnce([
          {
            id: 'ord-1',
            customer_id: clientUser.id,
            status: 'PAID',
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'oi-1',
            order_id: 'ord-1',
            sku_id: 'sku-1',
            sku_code: 'SKU-001',
            product_name: 'Smartwatch',
            quantity: 1,
            unit_price_amount: '500.00',
          },
        ]);

      mockIncidentRepo.getReturnedQuantityForOrderItem.mockResolvedValueOnce(1); // already returned 1

      await expect(
        service.createIncident(
          'ord-1',
          {
            type: 'RETURN',
            reason: 'Devolución duplicada',
            items: [{ orderItemId: 'oi-1', quantity: 1 }],
          },
          clientUser,
          context,
        ),
      ).rejects.toThrow(InvalidIncidentItemQuantityError);
    });

    it('rechaza DELIVERY_CHANGE si la orden ya fue entregada o está en tránsito', async () => {
      mockDataSource.query.mockResolvedValueOnce([
        {
          id: 'ord-1',
          customer_id: clientUser.id,
          status: 'IN_TRANSIT',
        },
      ]);

      await expect(
        service.createIncident(
          'ord-1',
          {
            type: 'DELIVERY_CHANGE',
            reason: 'Cambio de dirección tarde',
          },
          clientUser,
          context,
        ),
      ).rejects.toThrow(DeliveryChangeNotAllowedAfterShippingError);
    });
  });

  describe('approveIncident & rejectIncident', () => {
    it('permite a un agente de call center aprobar una incidencia en estado REPORTED', async () => {
      mockIncidentRepo.findById.mockResolvedValueOnce({
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        customerId: clientUser.id,
        status: 'REPORTED',
        type: 'RETURN',
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      mockIncidentRepo.updateStatus.mockResolvedValueOnce({
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        status: 'APPROVED',
        type: 'RETURN',
        resolutionNotes: 'Aprobado formalmente.',
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.approveIncident(
        'inc-1',
        { notes: 'Aprobado formalmente.' },
        agentUser,
        context,
      );

      expect(result.status).toBe('APPROVED');
      expect(mockOutboxService.enqueue).toHaveBeenCalledTimes(2);
      expect(mockOutboxService.enqueue.mock.calls[1]?.[1]).toMatchObject({
        jobType: INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
        deduplicationKey: 'notification-incident-inc-1-APPROVED',
        payload: { status: 'APPROVED' },
      });
    });

    it('notifica al cliente cuando se rechaza una incidencia', async () => {
      mockIncidentRepo.findById.mockResolvedValueOnce({
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        customerId: clientUser.id,
        status: 'REPORTED',
        type: 'RETURN',
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      mockIncidentRepo.updateStatus.mockResolvedValueOnce({
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        status: 'REJECTED',
        type: 'RETURN',
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.rejectIncident(
        'inc-1',
        { reason: 'No cumple con la política de devoluciones.' },
        agentUser,
        context,
      );

      expect(result.status).toBe('REJECTED');
      expect(mockOutboxService.enqueue).toHaveBeenCalledTimes(2);
      expect(mockOutboxService.enqueue.mock.calls[1]?.[1]).toMatchObject({
        jobType: INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
        deduplicationKey: 'notification-incident-inc-1-REJECTED',
        payload: { status: 'REJECTED' },
      });
    });

    it('falla al intentar aprobar una incidencia que ya no está en estado REPORTED', async () => {
      mockIncidentRepo.findById.mockResolvedValueOnce({
        id: 'inc-1',
        status: 'PROCESSED',
        type: 'RETURN',
        items: [],
      });

      await expect(
        service.approveIncident(
          'inc-1',
          { notes: 'Aprobado.' },
          agentUser,
          context,
        ),
      ).rejects.toThrow(InvalidIncidentStatusTransitionError);
    });
  });

  describe('processIncident', () => {
    it('procesa compensaciones exitosamente (reembolso en PayKlik y movimiento de inventario)', async () => {
      mockIncidentRepo.findById.mockResolvedValueOnce({
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        customerId: clientUser.id,
        status: 'APPROVED',
        type: 'RETURN',
        refundAmount: 500.0,
        items: [
          {
            id: 'item-1',
            skuId: 'sku-1',
            skuCode: 'SKU-001',
            quantity: 1,
            unitPrice: 500,
            subtotal: 500,
            createdAt: new Date(),
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      mockDataSource.query
        .mockResolvedValueOnce([{ id: 'pay-123' }]) // select payment
        .mockResolvedValueOnce([{ id: 'loc-1' }]); // select location

      mockIncidentRepo.updateStatus.mockResolvedValueOnce({
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        status: 'PROCESSED',
        type: 'RETURN',
        refundAmount: 500.0,
        refundPaymentId: 'ref-pay-123',
        inventoryMovementId: 'mov-inv-123',
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.processIncident(
        'inc-1',
        { notes: 'Compensaciones ejecutadas.' },
        agentUser,
        context,
      );

      expect(result.status).toBe('PROCESSED');
      expect(mockPaymentUseCases.refundPayment).toHaveBeenCalledTimes(1);
      expect(mockInventoryUseCases.createMovement).toHaveBeenCalledTimes(1);
      expect(
        mockInventoryUseCases.createMovement.mock.calls[0]?.[2],
      ).toMatchObject({ idempotencyKey: 'incident-return:inc-1:item-1' });
      expect(mockIncidentRepo.linkInventoryMovementToItem).toHaveBeenCalledWith(
        'item-1',
        'mov-inv-123',
      );
      expect(mockOutboxService.enqueue).toHaveBeenCalledTimes(2);
      expect(mockOutboxService.enqueue.mock.calls[0]?.[1]).toMatchObject({
        deduplicationKey: 'incident-processed-inc-1',
      });
      expect(mockOutboxService.enqueue.mock.calls[1]?.[1]).toMatchObject({
        jobType: INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
        deduplicationKey: 'notification-incident-inc-1-PROCESSED',
        payload: { status: 'PROCESSED' },
      });
    });

    it('reutiliza la clave del reembolso si falla la persistencia del estado de la incidencia', async () => {
      const incident = {
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        customerId: clientUser.id,
        status: 'APPROVED',
        type: 'RETURN',
        refundAmount: 500,
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockIncidentRepo.findById.mockResolvedValue(incident);
      mockDataSource.query.mockResolvedValue([{ id: 'pay-123' }]);
      mockIncidentRepo.updateStatus
        .mockRejectedValueOnce(new Error('Fallo al guardar el estado'))
        .mockResolvedValueOnce({
          ...incident,
          status: 'PROCESSED',
          refundPaymentId: 'ref-pay-123',
        });

      await expect(
        service.processIncident(
          'inc-1',
          {},
          agentUser,
          { ...context, idempotencyKey: 'solicitud-1' },
        ),
      ).rejects.toThrow('Fallo al guardar el estado');

      await service.processIncident(
        'inc-1',
        {},
        agentUser,
        { ...context, idempotencyKey: 'solicitud-2' },
      );

      expect(mockPaymentUseCases.refundPayment).toHaveBeenCalledTimes(2);
      expect(
        mockPaymentUseCases.refundPayment.mock.calls.map(
          ([, , , refundContext]) => refundContext.idempotencyKey,
        ),
      ).toEqual(['incident-refund:inc-1', 'incident-refund:inc-1']);
    });

    it('registra un movimiento distinto y asociado para cada ítem devuelto', async () => {
      const incidentItems = [
        { id: 'item-1', skuId: 'sku-1', skuCode: 'SKU-001' },
        { id: 'item-2', skuId: 'sku-2', skuCode: 'SKU-002' },
        { id: 'item-3', skuId: 'sku-3', skuCode: 'SKU-003' },
      ].map((item) => ({
        ...item,
        incidentId: 'inc-1',
        orderItemId: `order-${item.id}`,
        productName: `Producto ${item.skuCode}`,
        quantity: 1,
        unitPrice: 100,
        subtotal: 100,
        createdAt: new Date(),
      }));

      mockIncidentRepo.findById.mockResolvedValueOnce({
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        customerId: clientUser.id,
        status: 'APPROVED',
        type: 'RETURN',
        items: incidentItems,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      mockInventoryUseCases.createMovement
        .mockResolvedValueOnce({ id: 'movement-1' })
        .mockResolvedValueOnce({ id: 'movement-2' })
        .mockResolvedValueOnce({ id: 'movement-3' });
      mockIncidentRepo.updateStatus.mockResolvedValueOnce({
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        status: 'PROCESSED',
        type: 'RETURN',
        inventoryMovementId: 'movement-1',
        items: incidentItems.map((item, index) => ({
          ...item,
          inventoryMovementId: `movement-${index + 1}`,
        })),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.processIncident(
        'inc-1',
        {},
        agentUser,
        context,
      );

      expect(mockInventoryUseCases.createMovement).toHaveBeenCalledTimes(3);
      expect(
        mockInventoryUseCases.createMovement.mock.calls.map(
          ([, , movementContext]) => movementContext.idempotencyKey,
        ),
      ).toEqual([
        'incident-return:inc-1:item-1',
        'incident-return:inc-1:item-2',
        'incident-return:inc-1:item-3',
      ]);
      expect(
        mockIncidentRepo.linkInventoryMovementToItem.mock.calls,
      ).toEqual([
        ['item-1', 'movement-1'],
        ['item-2', 'movement-2'],
        ['item-3', 'movement-3'],
      ]);
      expect(mockIncidentRepo.updateStatus.mock.calls[0]?.[5]).toBe(
        'movement-1',
      );
      expect(result.items.map((item) => item.inventoryMovementId)).toEqual([
        'movement-1',
        'movement-2',
        'movement-3',
      ]);
    });

    it('reintenta el enlace del mismo movimiento sin cambiar la clave idempotente', async () => {
      const incident = {
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        customerId: clientUser.id,
        status: 'COMPENSATING_PENDING',
        type: 'RETURN',
        items: [
          {
            id: 'item-1',
            incidentId: 'inc-1',
            orderItemId: 'order-item-1',
            skuId: 'sku-1',
            skuCode: 'SKU-001',
            productName: 'Producto 1',
            quantity: 1,
            unitPrice: 100,
            subtotal: 100,
            createdAt: new Date(),
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockIncidentRepo.findById.mockResolvedValueOnce(incident).mockResolvedValueOnce(incident);
      mockIncidentRepo.linkInventoryMovementToItem
        .mockRejectedValueOnce(new Error('Fallo al guardar la asociación'))
        .mockResolvedValueOnce(undefined);
      mockIncidentRepo.updateStatus
        .mockResolvedValueOnce({
          ...incident,
          status: 'COMPENSATING_PENDING',
        })
        .mockResolvedValueOnce({
          ...incident,
          status: 'PROCESSED',
          inventoryMovementId: 'movement-1',
          items: incident.items.map((item) => ({
            ...item,
            inventoryMovementId: 'movement-1',
          })),
        });

      const firstAttempt = await service.processIncident(
        'inc-1',
        {},
        agentUser,
        context,
      );
      const retry = await service.processIncident(
        'inc-1',
        {},
        agentUser,
        context,
      );

      expect(firstAttempt.status).toBe('COMPENSATING_PENDING');
      expect(retry.status).toBe('PROCESSED');
      expect(mockInventoryUseCases.createMovement).toHaveBeenCalledTimes(2);
      expect(
        mockInventoryUseCases.createMovement.mock.calls.map(
          ([, , movementContext]) => movementContext.idempotencyKey,
        ),
      ).toEqual([
        'incident-return:inc-1:item-1',
        'incident-return:inc-1:item-1',
      ]);
    });

    it('no repite reingresos históricos cuyo movimiento no se puede asociar por ítem', async () => {
      const legacyIncident = {
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        customerId: clientUser.id,
        status: 'COMPENSATING_PENDING',
        type: 'RETURN',
        inventoryMovementId: 'legacy-movement-reference',
        items: [
          {
            id: 'item-1',
            incidentId: 'inc-1',
            orderItemId: 'order-item-1',
            skuId: 'sku-1',
            skuCode: 'SKU-001',
            productName: 'Producto 1',
            quantity: 1,
            unitPrice: 100,
            subtotal: 100,
            createdAt: new Date(),
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockIncidentRepo.findById.mockResolvedValueOnce(legacyIncident);
      mockIncidentRepo.updateStatus.mockResolvedValueOnce(legacyIncident);

      const result = await service.processIncident(
        'inc-1',
        {},
        agentUser,
        context,
      );

      expect(result.inventoryMovementId).toBe('legacy-movement-reference');
      expect(mockIncidentRepo.updateStatus.mock.calls[0]?.[1]).toBe(
        'COMPENSATING_PENDING',
      );
      expect(mockInventoryUseCases.createMovement).not.toHaveBeenCalled();
      expect(mockIncidentRepo.linkInventoryMovementToItem).not.toHaveBeenCalled();
    });

    it('marca estado COMPENSATING_PENDING si la pasarela de reembolso falla', async () => {
      mockIncidentRepo.findById.mockResolvedValueOnce({
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        customerId: clientUser.id,
        status: 'APPROVED',
        type: 'RETURN',
        refundAmount: 500.0,
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      mockDataSource.query.mockResolvedValueOnce([{ id: 'pay-123' }]); // select payment
      mockPaymentUseCases.refundPayment.mockRejectedValueOnce(
        new Error('PayKlik gateway timeout'),
      );

      mockIncidentRepo.updateStatus.mockResolvedValueOnce({
        id: 'inc-1',
        incidentNumber: 'INC-2026-00001',
        orderId: 'ord-1',
        status: 'COMPENSATING_PENDING',
        type: 'RETURN',
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.processIncident(
        'inc-1',
        { notes: 'Intento de compensación.' },
        agentUser,
        context,
      );

      expect(result.status).toBe('COMPENSATING_PENDING');
      expect(mockOutboxService.enqueue).toHaveBeenCalledTimes(2);
      expect(mockOutboxService.enqueue.mock.calls[1]?.[1]).toMatchObject({
        jobType: INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
        deduplicationKey: 'notification-incident-inc-1-COMPENSATING_PENDING',
        payload: { status: 'COMPENSATING_PENDING' },
      });
    });
  });
});
