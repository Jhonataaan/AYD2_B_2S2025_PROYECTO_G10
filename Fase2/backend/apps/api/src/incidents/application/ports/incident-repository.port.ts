import type { IncidentQueryDto, PaginatedIncidentsResultDto } from '@sgo/contracts';
import type { EntityManager } from 'typeorm';
import type { Incident } from '../../domain/incident.js';

export interface CreateIncidentRecord {
  incidentNumber: string;
  orderId: string;
  customerId: string;
  type: string;
  status: string;
  reason: string;
  evidenceUrl?: string | null;
  refundAmount?: number | null;
  refundCurrency?: string;
  items: Array<{
    orderItemId: string;
    skuId: string;
    skuCode: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }>;
}

export interface IncidentRepositoryPort {
  create(data: CreateIncidentRecord, manager?: EntityManager): Promise<Incident>;
  findById(id: string): Promise<Incident | null>;
  findByIncidentNumber(incidentNumber: string): Promise<Incident | null>;
  findByOrderId(orderId: string): Promise<Incident[]>;
  findPaginated(query: IncidentQueryDto): Promise<PaginatedIncidentsResultDto>;
  updateStatus(
    id: string,
    status: string,
    resolutionNotes?: string | null,
    agentId?: string | null,
    refundPaymentId?: string | null,
    inventoryMovementId?: string | null,
    manager?: any,
  ): Promise<Incident>;
  getReturnedQuantityForOrderItem(
    orderItemId: string,
    manager?: EntityManager,
  ): Promise<number>;
  countActiveIncidentsForOrder(
    orderId: string,
    manager?: EntityManager,
  ): Promise<number>;
  linkInventoryMovementToItem(
    itemId: string,
    movementId: string,
  ): Promise<void>;
  generateNextIncidentNumber(manager: EntityManager): Promise<string>;
}

export const INCIDENT_REPOSITORY = Symbol('INCIDENT_REPOSITORY');
