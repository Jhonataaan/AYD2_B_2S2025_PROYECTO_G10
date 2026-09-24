export type IncidentType = 'CHANGE' | 'RETURN' | 'DELIVERY_CHANGE';

export type IncidentStatus =
  | 'REPORTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'PROCESSED'
  | 'COMPENSATING_PENDING'
  | 'CANCELLED';

export interface CreateIncidentItemInput {
  orderItemId: string;
  quantity: number;
}

export interface CreateIncidentInput {
  type: IncidentType;
  reason: string;
  evidenceUrl?: string;
  items?: CreateIncidentItemInput[];
}

export interface ApproveIncidentInput {
  notes?: string;
}

export interface RejectIncidentInput {
  reason: string;
}

export interface ProcessIncidentInput {
  locationId?: string;
  notes?: string;
}

export interface IncidentQueryFilters {
  type?: IncidentType;
  status?: IncidentStatus;
  orderId?: string;
  customerId?: string;
  page?: number;
  limit?: number;
}

export interface IncidentItemDto {
  id: string;
  incidentId: string;
  orderItemId: string;
  skuId: string;
  skuCode: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  unitPriceFormatted: string;
  subtotal: number;
  subtotalFormatted: string;
  inventoryMovementId?: string;
  createdAt: string;
}

export interface IncidentDto {
  id: string;
  incidentNumber: string;
  orderId: string;
  orderNumber?: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  type: IncidentType;
  status: IncidentStatus;
  reason: string;
  evidenceUrl?: string;
  resolutionNotes?: string;
  refundAmount?: number;
  refundAmountFormatted?: string;
  refundCurrency: string;
  refundPaymentId?: string;
  /** Referencia de compatibilidad al primer movimiento; el detalle está en cada ítem. */
  inventoryMovementId?: string;
  assignedAgentId?: string;
  items: IncidentItemDto[];
  createdAt: string;
  updatedAt: string;
}

export interface IncidentSummaryDto {
  id: string;
  incidentNumber: string;
  orderId: string;
  orderNumber?: string;
  customerId: string;
  customerName?: string;
  type: IncidentType;
  status: IncidentStatus;
  reason: string;
  itemsCount: number;
  refundAmount?: number;
  refundAmountFormatted?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedIncidentsResultDto {
  items: IncidentSummaryDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
