import type { OperationContext } from '../common/operation-context.js';

export const ERP_EXPORT_PORT = Symbol('ERP_EXPORT_PORT');

export type ErpScenario =
  | 'ACCEPTED'
  | 'REJECTED_FORMAT'
  | 'HTTP_500'
  | 'TIMEOUT_AFTER_IMPORT'
  | 'FAIL_FIRST_N';

export interface ErpSimulatorHealth {
  status: 'ok' | 'ready' | 'down';
  service: string;
  system?: string;
  timestamp: string;
  activeScenario?: ErpScenario;
  totalImports?: number;
}

export interface ErpScenarioState {
  scenario: ErpScenario;
  failFirstNCount?: number;
  currentFailCount?: number;
}

export interface SetErpScenarioRequest {
  scenario: ErpScenario;
  failFirstNCount?: number;
}

export interface ErpImportRecord {
  importId: string;
  idempotencyKey?: string;
  format: 'CSV' | 'XML';
  checksum: string;
  rawContent: string;
  lineCount: number;
  totalCalculated: number;
  declaredTotal?: number;
  status: 'RECEIVED' | 'REJECTED';
  discrepancies: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ErpExportRequest {
  periodStart: string;
  periodEnd: string;
  format: 'CSV' | 'XML';
  content: string;
  declaredTotal?: number;
}

export interface ErpExportResult {
  externalBatchId: string;
  status: 'RECEIVED' | 'REJECTED';
  checksum: string;
  lineCount?: number;
  totalCalculated?: number;
  discrepancies?: string[];
  reason?: string;
}

export interface ErpExportPort {
  sendExport(
    request: ErpExportRequest,
    context: OperationContext,
  ): Promise<ErpExportResult>;

  getImportStatus(
    batchId: string,
    context: OperationContext,
  ): Promise<ErpExportResult | null>;
}
