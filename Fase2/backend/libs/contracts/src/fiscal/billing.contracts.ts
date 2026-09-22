export type InvoiceStatus = 'PENDING' | 'SENT' | 'CERTIFIED' | 'REJECTED';

export const INVOICE_GENERATION_JOB_TYPE = 'billing.invoice.generation.requested';

export interface InvoiceGenerationJobPayload {
    invoiceId: string;
    orderId: string;
    customerId: string;
    taxId: string;
    customerName: string;
    totalAmount: string;
    currency: string;
    idempotencyKey: string;
}

export interface InvoiceDto {
    id: string;
    orderId: string;
    customerId: string;
    taxId: string;
    customerName: string;
    series: string | null;
    documentNumber: string | null;
    authorizationNumber: string | null;
    xml: string | null;
    hash: string | null;
    status: InvoiceStatus;
    totalAmount: string;
    currency: string;
    rejectionReason: string | null;
    attempts: number;
    certifiedAt: string | null;
    createdAt: string;
    updatedAt: string;
}