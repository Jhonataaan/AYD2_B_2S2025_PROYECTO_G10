import type { Money, OperationContext } from '../common/operation-context.js';

export const FISCAL_PORT = Symbol('FISCAL_PORT');

export type SatScenarioType =
  | 'CERTIFIED'
  | 'REJECTED_XML'
  | 'DELAYED_CERTIFICATION'
  | 'HTTP_500'
  | 'TIMEOUT_AFTER_RECEIVE'
  | 'FAIL_FIRST_N';

export interface SatSimulatorHealth {
  status: string;
  service: string;
  timestamp: string;
  uptime?: number;
  activeScenario?: SatScenarioType;
  totalInvoices?: number;
}

export interface SatScenarioState {
  scenario: SatScenarioType;
  failFirstNCount?: number;
  currentFailCount?: number;
}

export interface SetSatScenarioRequest {
  scenario: SatScenarioType;
  failFirstNCount?: number;
}

export interface SatInvoiceRecord {
  id: string;
  idempotencyKey?: string;
  xml: string;
  hash: string;
  status: 'CERTIFIED' | 'REJECTED' | 'PENDING';
  authorizationNumber?: string;
  series?: string;
  documentNumber?: string;
  validationError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FiscalDocumentRequest {
  orderId: string;
  customerTaxId: string;
  total: Money;
  xml: string;
  idempotencyKey?: string;
}

export interface FiscalDocumentResult {
  id?: string;
  status: 'CERTIFIED' | 'REJECTED' | 'PENDING';
  authorizationCode?: string;
  series?: string;
  documentNumber?: string;
  certifiedXml?: string;
  hash?: string;
  reason?: string;
}

export interface FiscalPort {
  certify(
    request: FiscalDocumentRequest,
    context?: OperationContext,
  ): Promise<FiscalDocumentResult>;

  getInvoiceById(id: string): Promise<FiscalDocumentResult>;

  getInvoiceByKey(key: string): Promise<FiscalDocumentResult>;
}

export type FiscalProviderPort = FiscalPort;