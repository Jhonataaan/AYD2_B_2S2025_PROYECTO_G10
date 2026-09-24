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
  let mockDataSource: { query: ReturnType<typeof vi.fn>; manager: any };
  let mockIncidentRepo: {
    create: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findByOrderId: ReturnType<typeof vi.fn>;
    findPaginated: ReturnType<typeof vi.fn>;
    updateStatus: ReturnType<typeof vi.fn>;
    getReturnedQuantityForOrderItem: ReturnType<typeof vi.fn>;
    countActiveIncidentsForOrder: ReturnType<typeof vi.fn>;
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
    channel: 'WEB',
  };

  beforeEach(() => {
    mockDataSource = {
      query: vi.fn(),
      manager: {},
      transaction: vi.fn((cb) => cb({})),
    };

    mockIncidentRepo = {
      create: vi.fn(),
      findById: vi.fn(),
      findByOrderId: vi.fn(),
      findPaginated: vi.fn(),
      updateStatus: vi.fn(),
      getReturnedQuantityForOrderItem: vi.fn().mockResolvedValue(0),
      countActiveIncidentsForOrder: vi.fn().mockResolvedValue(0),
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
