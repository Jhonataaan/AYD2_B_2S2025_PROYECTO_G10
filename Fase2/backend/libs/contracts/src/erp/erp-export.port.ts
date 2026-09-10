import type { OperationContext } from '../common/operation-context.js';

export const ERP_EXPORT_PORT = Symbol('ERP_EXPORT_PORT');

export interface ErpExportRequest {
  periodStart: string;
  periodEnd: string;
  format: 'CSV' | 'XML';
  content: string;
}

export interface ErpExportResult {
  externalBatchId: string;
  status: 'RECEIVED' | 'REJECTED';
  reason?: string;
}

export interface ErpExportPort {
  sendExport(
    request: ErpExportRequest,
    context: OperationContext,
  ): Promise<ErpExportResult>;
}
