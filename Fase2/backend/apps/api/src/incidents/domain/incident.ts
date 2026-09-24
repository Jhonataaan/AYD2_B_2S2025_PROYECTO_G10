import type { IncidentStatus, IncidentType } from '@sgo/contracts';
import type { IncidentItem } from './incident-item.js';

export interface Incident {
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
  evidenceUrl?: string | null;
  resolutionNotes?: string | null;
  refundAmount?: number | null;
  refundCurrency: string;
  refundPaymentId?: string | null;
  /** Referencia de compatibilidad al primer movimiento; el detalle vive por ítem. */
  inventoryMovementId?: string | null;
  assignedAgentId?: string | null;
  items: IncidentItem[];
  createdAt: Date;
  updatedAt: Date;
}
