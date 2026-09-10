import type { Money, OperationContext } from '../common/operation-context.js';

export const FISCAL_PORT = Symbol('FISCAL_PORT');

export interface FiscalDocumentRequest {
  orderId: string;
  customerTaxId: string;
  total: Money;
  xml: string;
}

export interface FiscalDocumentResult {
  status: 'CERTIFIED' | 'REJECTED' | 'PENDING';
  authorizationCode?: string;
  certifiedXml?: string;
  reason?: string;
}

export interface FiscalPort {
  certify(
    request: FiscalDocumentRequest,
    context: OperationContext,
  ): Promise<FiscalDocumentResult>;
}
