export type ErpBatchStatus = 'PENDING' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'FAILED';

export interface UnexportedSale {
  orderId: string;
  orderNumber: string;
  confirmedAt: Date;
  totalAmount: string;
  currency: string;
  items: Array<{
    sku: string;
    productName: string;
    quantity: number;
    unitPrice: string;
    subtotal: string;
  }>;
}

export interface ErpBatchRecord {
  id: string;
  periodStart: Date;
  periodEnd: Date;
  format: 'CSV' | 'XML';
  salesCount: number;
  totalAmount: string;
  checksum: string;
  payloadContent: string;
  status: ErpBatchStatus;
  attempts: number;
  idempotencyKey: string;
  externalBatchId: string | null;
  ackPayload: Record<string, unknown> | null;
  lastErrorSanitized: string | null;
  executedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ErpBatchDetail extends ErpBatchRecord {
  sales: Array<{
    orderId: string;
    orderNumber: string;
    amount: string;
    batchStatus: string;
    confirmedAt: Date;
  }>;
}