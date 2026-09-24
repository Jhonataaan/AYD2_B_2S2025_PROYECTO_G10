import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import {
  INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
  type ApproveIncidentDto,
  type AuthUserContext,
  type CreateIncidentDto,
  type IncidentDto,
  type IncidentItemDto,
  type IncidentQueryDto,
  type OperationContext,
  type PaginatedIncidentsResultDto,
  type ProcessIncidentDto,
  type RejectIncidentDto,
} from '@sgo/contracts';
import { OutboxService } from '@sgo/outbox';
import {
  INCIDENT_REPOSITORY,
  type IncidentRepositoryPort,
} from './ports/incident-repository.port.js';
import {
  type IncidentUseCases,
} from './ports/incident-use-cases.port.js';
import {
  PAYMENT_USE_CASES,
  type PaymentUseCases,
} from '../../payments/application/ports/payment-use-cases.port.js';
import {
  INVENTORY_USE_CASES,
  type InventoryUseCases,
} from '../../inventory/application/ports/inventory-use-cases.port.js';
import {
  DeliveryChangeNotAllowedAfterShippingError,
  DuplicateIncidentError,
  IncidentNotFoundError,
  InvalidIncidentItemQuantityError,
  InvalidIncidentStatusTransitionError,
  OrderNotEligibleForIncidentError,
} from '../domain/incident.errors.js';
import type { Incident } from '../domain/incident.js';

@Injectable()
export class IncidentsService implements IncidentUseCases {
  private readonly logger = new Logger(IncidentsService.name);

  constructor(
    private readonly dataSource: DataSource,
    @Inject(INCIDENT_REPOSITORY)
    private readonly incidentRepo: IncidentRepositoryPort,
    @Inject(PAYMENT_USE_CASES)
    private readonly paymentUseCases: PaymentUseCases,
    @Inject(INVENTORY_USE_CASES)
    private readonly inventoryUseCases: InventoryUseCases,
    private readonly outboxService: OutboxService,
  ) {}

  async createIncident(
    orderId: string,
    dto: CreateIncidentDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<IncidentDto> {
    const { incident, orderNumber } = await this.dataSource.transaction(
      (manager) =>
        this.createIncidentInTransaction(
          orderId,
          dto,
          user,
          context,
          manager,
        ),
    );

    this.logger.log(
      `Incident created: ${incident.incidentNumber} (${incident.type}) for Order ${orderNumber}`,
    );

    return this.mapToDto(incident);
  }

  private async createIncidentInTransaction(
    orderId: string,
    dto: CreateIncidentDto,
    user: AuthUserContext,
    context: OperationContext,
    manager: EntityManager,
  ): Promise<{ incident: Incident; orderNumber: string }> {
    // Bloquear la orden durante validación y registro para serializar devoluciones.
    const orderRows = await manager.query(
      `SELECT o.id, o.order_number, o.customer_id, o.status, o.total_amount, o.total_currency
       FROM orders.orders o
       WHERE o.id = $1
       FOR UPDATE`,
      [orderId],
    );

    if (!orderRows || orderRows.length === 0) {
      throw new NotFoundException('La orden especificada no existe.');
    }

    const order = orderRows[0];

    const isStaff = this.isStaffUser(user);
    if (!isStaff && order.customer_id !== user.id) {
      throw new ForbiddenException(
        'No tienes permisos para registrar incidencias sobre esta orden.',
      );
    }

    const eligibleStatuses = [
      'PAID',
      'CONFIRMED',
      'PREPARING',
      'IN_TRANSIT',
      'DELIVERED',
    ];
    if (!eligibleStatuses.includes(order.status)) {
      throw new OrderNotEligibleForIncidentError(
        order.status,
        `La orden se encuentra en estado '${order.status}'. Solo se permiten incidencias sobre órdenes pagadas o en curso.`,
      );
    }

    // 2. Aplicar las reglas para cambios de entrega.
    if (dto.type === 'DELIVERY_CHANGE') {
      const allowedShippingStatuses = ['CONFIRMED', 'PREPARING'];
      if (!allowedShippingStatuses.includes(order.status)) {
        throw new DeliveryChangeNotAllowedAfterShippingError(
          order.status,
        );
      }
    }

    // 3. Evitar solicitudes de cambio de entrega duplicadas.
    const activeClaims =
      await this.incidentRepo.countActiveIncidentsForOrder(orderId, manager);
    if (activeClaims > 0 && dto.type === 'DELIVERY_CHANGE') {
      throw new DuplicateIncidentError(
        'Ya existe una solicitud de cambio de entrega activa para esta orden.',
      );
    }

    // 4. Consultar los ítems originales de la orden.
    const orderItemRows = await manager.query(
      `SELECT oi.id, oi.sku_id, oi.sku, oi.product_name, oi.quantity, oi.unit_price_amount, oi.subtotal_amount
       FROM orders.order_items oi
       WHERE oi.order_id = $1`,
      [orderId],
    );

    const itemsToCreate: {
      orderItemId: string;
      skuId: string;
      skuCode: string;
      productName: string;
      quantity: number;
      unitPrice: number;
      subtotal: number;
    }[] = [];

    let totalRefundAmount = 0;

    // 5. Validar los productos y cantidades de cambios o devoluciones.
    if (dto.type === 'CHANGE' || dto.type === 'RETURN') {
      if (!dto.items || dto.items.length === 0) {
        throw new InvalidIncidentItemQuantityError(
          orderId,
          0,
          1,
          'Debes seleccionar al menos un producto para la devolución o cambio.',
        );
      }

      for (const reqItem of dto.items) {
        const matchingOrderItem = orderItemRows.find(
          (oi: any) => oi.id === reqItem.orderItemId,
        );

        if (!matchingOrderItem) {
          throw new InvalidIncidentItemQuantityError(
            reqItem.orderItemId,
            reqItem.quantity,
            0,
            `El ítem con ID ${reqItem.orderItemId} no pertenece a esta orden.`,
          );
        }

        const previouslyReturned =
          await this.incidentRepo.getReturnedQuantityForOrderItem(
            reqItem.orderItemId,
            manager,
          );

        const availableToReturn =
          matchingOrderItem.quantity - previouslyReturned;

        if (reqItem.quantity <= 0 || reqItem.quantity > availableToReturn) {
          throw new InvalidIncidentItemQuantityError(
            reqItem.orderItemId,
            reqItem.quantity,
            availableToReturn,
            `La cantidad solicitada (${reqItem.quantity}) excede las unidades elegibles disponibles (${availableToReturn}) para el producto ${matchingOrderItem.product_name || matchingOrderItem.sku}.`,
          );
        }

        const unitPrice = parseFloat(
          matchingOrderItem.unit_price_amount || '0',
        );
        const subtotal = unitPrice * reqItem.quantity;
        totalRefundAmount += subtotal;

        itemsToCreate.push({
          orderItemId: matchingOrderItem.id,
          skuId: matchingOrderItem.sku_id,
          skuCode: matchingOrderItem.sku || 'SKU',
          productName: matchingOrderItem.product_name || 'Producto',
          quantity: reqItem.quantity,
          unitPrice,
          subtotal,
        });
      }
    }

    // 6. Generar el número con bloqueo transaccional e insertar la incidencia.
    const incidentNumber =
      await this.incidentRepo.generateNextIncidentNumber(manager);
    const incident = await this.incidentRepo.create(
      {
        incidentNumber,
        orderId,
        customerId: order.customer_id,
        type: dto.type,
        status: 'REPORTED',
        reason: dto.reason,
        evidenceUrl: dto.evidenceUrl || null,
        refundAmount: dto.type === 'RETURN' ? totalRefundAmount : null,
        refundCurrency: 'GTQ',
        items: itemsToCreate,
      },
      manager,
    );

    // 7. Encolar el evento outbox en la misma transacción.
    await this.outboxService.enqueue(manager, {
      jobType: 'incident.created.v1',
      aggregateType: 'incident',
      aggregateId: incident.id,
      payloadVersion: 1,
      deduplicationKey: `incident-created-${incident.id}`,
      correlationId: context.correlationId,
      payload: {
        incidentId: incident.id,
        incidentNumber: incident.incidentNumber,
        orderId: incident.orderId,
        customerId: incident.customerId,
        type: incident.type,
        status: incident.status,
        reason: incident.reason,
        itemsCount: itemsToCreate.length,
        refundAmount: totalRefundAmount,
      },
    });

    await this.enqueueIncidentStatusNotification(
      manager,
      incident,
      incident.status,
      context.correlationId,
    );

    return { incident, orderNumber: order.order_number };
  }

  async getIncidentById(
    idOrNumber: string,
    user: AuthUserContext,
  ): Promise<IncidentDto> {
    const incident = await this.incidentRepo.findById(idOrNumber);
    if (!incident) {
      throw new IncidentNotFoundError(idOrNumber);
    }

    const isStaff = this.isStaffUser(user);
    if (!isStaff && incident.customerId !== user.id) {
      throw new IncidentNotFoundError(idOrNumber);
    }

    return this.mapToDto(incident);
  }

  async listIncidentsByOrder(
    orderId: string,
    user: AuthUserContext,
  ): Promise<IncidentDto[]> {
    const isStaff = this.isStaffUser(user);

    // If client, verify order belongs to them
    if (!isStaff) {
      const orderRows = await this.dataSource.query(
        `SELECT customer_id FROM orders.orders WHERE id = $1`,
        [orderId],
      );
      if (!orderRows || orderRows[0]?.customer_id !== user.id) {
        return [];
      }
    }

    const incidents = await this.incidentRepo.findByOrderId(orderId);
    return incidents.map((inc) => this.mapToDto(inc));
  }

  async listIncidents(
    query: IncidentQueryDto,
    user: AuthUserContext,
  ): Promise<PaginatedIncidentsResultDto> {
    const isStaff = this.isStaffUser(user);
    const effectiveCustomerId = isStaff ? query.customerId : user.id;

    const result = await this.incidentRepo.findPaginated({
      ...query,
      customerId: effectiveCustomerId,
    });

    return {
      items: result.items,
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
    };
  }

  async approveIncident(
    incidentId: string,
    dto: ApproveIncidentDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<IncidentDto> {
    const incident = await this.incidentRepo.findById(incidentId);
    if (!incident) {
      throw new IncidentNotFoundError(incidentId);
    }

    if (
      incident.status !== 'REPORTED' &&
      incident.status !== 'COMPENSATING_PENDING'
    ) {
      throw new InvalidIncidentStatusTransitionError(
        incident.status,
        'APPROVED',
      );
    }

    const updated = await this.dataSource.transaction(async (manager) => {
      const res = await this.incidentRepo.updateStatus(
        incident.id,
        'APPROVED',
        dto.notes || 'Aprobado por soporte.',
        user.id,
        undefined,
        undefined,
        manager,
      );

      const resolvedId = res?.id || incident.id;
      const resolvedNumber = res?.incidentNumber || incident.incidentNumber;

      await this.outboxService.enqueue(manager, {
        jobType: 'incident.approved.v1',
        aggregateType: 'incident',
        aggregateId: resolvedId,
        payloadVersion: 1,
        deduplicationKey: `incident-approved-${resolvedId}`,
        correlationId: context.correlationId,
        payload: {
          incidentId: resolvedId,
          incidentNumber: resolvedNumber,
          status: 'APPROVED',
          approvedBy: user.id,
          notes: dto.notes,
        },
      });

      await this.enqueueIncidentStatusNotification(
        manager,
        incident,
        'APPROVED',
        context.correlationId,
      );

      return res;
    });

    return this.mapToDto(updated);
  }

  async rejectIncident(
    incidentId: string,
    dto: RejectIncidentDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<IncidentDto> {
    const incident = await this.incidentRepo.findById(incidentId);
    if (!incident) {
      throw new IncidentNotFoundError(incidentId);
    }

    if (incident.status !== 'REPORTED' && incident.status !== 'APPROVED') {
      throw new InvalidIncidentStatusTransitionError(
        incident.status,
        'REJECTED',
      );
    }

    const updated = await this.dataSource.transaction(async (manager) => {
      const res = await this.incidentRepo.updateStatus(
        incident.id,
        'REJECTED',
        dto.reason,
        user.id,
        undefined,
        undefined,
        manager,
      );

      const resolvedId = res?.id || incident.id;
      const resolvedNumber = res?.incidentNumber || incident.incidentNumber;

      await this.outboxService.enqueue(manager, {
        jobType: 'incident.rejected.v1',
        aggregateType: 'incident',
        aggregateId: resolvedId,
        payloadVersion: 1,
        deduplicationKey: `incident-rejected-${resolvedId}`,
        correlationId: context.correlationId,
        payload: {
          incidentId: resolvedId,
          incidentNumber: resolvedNumber,
          status: 'REJECTED',
          reason: dto.reason,
          rejectedBy: user.id,
        },
      });

      await this.enqueueIncidentStatusNotification(
        manager,
        incident,
        'REJECTED',
        context.correlationId,
      );

      return res;
    });

    return this.mapToDto(updated);
  }

  async processIncident(
    incidentId: string,
    dto: ProcessIncidentDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<IncidentDto> {
    const incident = await this.incidentRepo.findById(incidentId);
    if (!incident) {
      throw new IncidentNotFoundError(incidentId);
    }

    if (
      incident.status !== 'APPROVED' &&
      incident.status !== 'COMPENSATING_PENDING'
    ) {
      throw new InvalidIncidentStatusTransitionError(
        incident.status,
        'PROCESSED',
      );
    }

    let refundPaymentId = incident.refundPaymentId;
    let inventoryMovementId = incident.inventoryMovementId;
    let compensationFailed = false;
    const inventoryMovementIds: string[] = [];

    // 1. Procesar el reembolso de una devolución, si corresponde.
    if (
      incident.type === 'RETURN' &&
      incident.refundAmount &&
      incident.refundAmount > 0 &&
      !refundPaymentId
    ) {
      try {
        // Buscar el pago original de la orden.
        const paymentRows = await this.dataSource.query(
          `SELECT id, amount_minor, status FROM payments.payments WHERE order_id = $1 AND status IN ('CAPTURED', 'APPROVED', 'SUCCEEDED', 'PAID') LIMIT 1`,
          [incident.orderId],
        );

        const refundMinor = Math.round(incident.refundAmount * 100);

        if (paymentRows && paymentRows.length > 0) {
          const originalPaymentId = paymentRows[0].id;
          const refundContext: OperationContext = {
            ...context,
            idempotencyKey: `incident-refund:${incident.id}`,
          };
          const refundResult = await this.paymentUseCases.refundPayment(
            originalPaymentId,
            { amountMinor: refundMinor },
            user,
            refundContext,
          );
          refundPaymentId =
            refundResult.id;
        } else {
          // Mantener una referencia de trazabilidad cuando no hay un pago capturado.
          refundPaymentId = `ref-sim-${incident.incidentNumber}-${Date.now()}`;
        }
      } catch (err: any) {
        compensationFailed = true;
        this.logger.error(
          `Error executing payment refund for incident ${incident.incidentNumber}: ${err.message}`,
          err.stack,
        );
      }
    }

    // 2. Reingresar cada ítem con una clave idempotente estable.
    const items = incident.items ?? [];
    const hasUnmappedLegacyMovement =
      Boolean(inventoryMovementId) &&
      items.length > 0 &&
      items.every((item) => !item.inventoryMovementId);

    if (hasUnmappedLegacyMovement) {
      compensationFailed = true;
      this.logger.warn(
        `La incidencia ${incident.incidentNumber} tiene un movimiento heredado sin asociación por ítem; requiere conciliación manual para evitar duplicar un reingreso previo.`,
      );
    }

    if (items.length > 0 && !compensationFailed && !hasUnmappedLegacyMovement) {
      try {
        const locationId = dto.locationId || 'DC-01';

        for (const item of items) {
          let movementId = item.inventoryMovementId || undefined;

          if (!movementId) {
            const movementContext: OperationContext = {
              ...context,
              idempotencyKey: `incident-return:${incident.id}:${item.id}`,
            };
            const movement = await this.inventoryUseCases.createMovement(
              {
                skuId: item.skuId || item.skuCode,
                locationId,
                type: 'ADJUSTMENT',
                quantity: item.quantity,
                reason: 'RETURN_RESTOCK',
              },
              user.id,
              movementContext,
            );

            if (!movement?.id) {
              throw new Error(
                `El reingreso del ítem ${item.id} no devolvió un ID de movimiento.`,
              );
            }

            movementId = movement.id;
            await this.incidentRepo.linkInventoryMovementToItem(
              item.id,
              movementId,
            );
          }

          inventoryMovementIds.push(movementId);
        }
      } catch (err: any) {
        compensationFailed = true;
        this.logger.error(
          `Error executing inventory restock for incident ${incident.incidentNumber}: ${err.message}`,
          err.stack,
        );
      }
    }

    if (inventoryMovementIds.length > 0) {
      // El campo superior se conserva como referencia compatible al primer movimiento.
      inventoryMovementId = inventoryMovementIds[0];
    }

    // 3. Determinar el estado final de la incidencia.
    const targetStatus = compensationFailed
      ? 'COMPENSATING_PENDING'
      : 'PROCESSED';

    const updated = await this.dataSource.transaction(async (manager) => {
      const res = await this.incidentRepo.updateStatus(
        incident.id,
        targetStatus,
        dto.notes ||
          (targetStatus === 'PROCESSED'
            ? 'Compensaciones completadas exitosamente.'
            : 'Compensación pendiente de reintento.'),
        user.id,
        refundPaymentId,
        inventoryMovementId,
        manager,
      );

      const resolvedId = res?.id || incident.id;
      const resolvedNumber = res?.incidentNumber || incident.incidentNumber;

      // Encolar los eventos del outbox dentro de la misma transacción.
      await this.outboxService.enqueue(manager, {
        jobType:
          targetStatus === 'PROCESSED'
            ? 'incident.processed.v1'
            : 'incident.compensation_failed.v1',
        aggregateType: 'incident',
        aggregateId: resolvedId,
        payloadVersion: 1,
        deduplicationKey: `incident-${targetStatus.toLowerCase()}-${resolvedId}`,
        correlationId: context.correlationId,
        payload: {
          incidentId: resolvedId,
          incidentNumber: resolvedNumber,
          status: targetStatus,
          refundPaymentId,
          inventoryMovementId,
          processedBy: user.id,
        },
      });

      await this.enqueueIncidentStatusNotification(
        manager,
        incident,
        targetStatus,
        context.correlationId,
      );

      return res;
    });

    return this.mapToDto(updated);
  }

  private isStaffUser(user: AuthUserContext): boolean {
    const roles: string[] = Array.isArray(user?.roles)
      ? user.roles
      : (user as any)?.role
        ? [(user as any).role]
        : [];
    return (
      roles.includes('CALL_CENTER') ||
      roles.includes('ADMIN') ||
      roles.includes('LOGISTICS') ||
      roles.includes('FINANCE')
    );
  }

  private async enqueueIncidentStatusNotification(
    manager: EntityManager,
    incident: Pick<
      Incident,
      'id' | 'incidentNumber' | 'orderId' | 'customerId' | 'type'
    >,
    status: Incident['status'],
    correlationId: string,
  ): Promise<void> {
    await this.outboxService.enqueue(manager, {
      jobType: INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
      aggregateType: 'INCIDENT',
      aggregateId: incident.id,
      payloadVersion: 1,
      deduplicationKey: `notification-incident-${incident.id}-${status}`,
      correlationId,
      payload: {
        incidentId: incident.id,
        userId: incident.customerId,
        orderId: incident.orderId,
        incidentNumber: incident.incidentNumber,
        type: incident.type,
        status,
      },
    });
  }

  private toIsoString(dateVal: any): string {
    if (!dateVal) return new Date().toISOString();
    if (dateVal instanceof Date) {
      return !isNaN(dateVal.getTime())
        ? dateVal.toISOString()
        : new Date().toISOString();
    }
    const parsed = new Date(dateVal);
    return !isNaN(parsed.getTime())
      ? parsed.toISOString()
      : new Date().toISOString();
  }

  private mapToDto(incident: Incident): IncidentDto {
    const refundFormatted =
      incident.refundAmount !== null && incident.refundAmount !== undefined
        ? `GTQ ${Number(incident.refundAmount).toFixed(2)}`
        : undefined;

    return {
      id: incident.id,
      incidentNumber: incident.incidentNumber,
      orderId: incident.orderId,
      customerId: incident.customerId,
      type: incident.type,
      status: incident.status,
      reason: incident.reason,
      evidenceUrl: incident.evidenceUrl || undefined,
      resolutionNotes: incident.resolutionNotes || undefined,
      refundAmount:
        incident.refundAmount !== null && incident.refundAmount !== undefined
          ? Math.round(Number(incident.refundAmount) * 100)
          : undefined,
      refundAmountFormatted: refundFormatted,
      refundCurrency: incident.refundCurrency,
      refundPaymentId: incident.refundPaymentId || undefined,
      inventoryMovementId: incident.inventoryMovementId || undefined,
      assignedAgentId: incident.assignedAgentId || undefined,
      items: (incident.items || []).map((it) => this.mapItemToDto(it)),
      createdAt: this.toIsoString(incident.createdAt),
      updatedAt: this.toIsoString(incident.updatedAt),
    };
  }

  private mapItemToDto(item: any): IncidentItemDto {
    const unitPriceNum = Number(item.unitPrice || 0);
    const subtotalNum = Number(item.subtotal || 0);

    return {
      id: item.id,
      incidentId: item.incidentId,
      orderItemId: item.orderItemId,
      skuId: item.skuId,
      skuCode: item.skuCode,
      productName: item.productName,
      quantity: item.quantity,
      unitPrice: Math.round(unitPriceNum * 100),
      unitPriceFormatted: `GTQ ${unitPriceNum.toFixed(2)}`,
      subtotal: Math.round(subtotalNum * 100),
      subtotalFormatted: `GTQ ${subtotalNum.toFixed(2)}`,
      inventoryMovementId: item.inventoryMovementId || undefined,
      createdAt: this.toIsoString(item.createdAt),
    };
  }

}
