import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthUserContext } from '@sgo/contracts';
import {
    INVOICE_GENERATION_JOB_TYPE,
    type InvoiceGenerationJobPayload,
} from '@sgo/contracts';
import { OutboxService } from '@sgo/outbox';

@Injectable()
export class BillingService {
    constructor(
        private readonly dataSource: DataSource,
        private readonly outboxService: OutboxService,
    ) {}

    async getInvoiceByOrderId(orderId: string, user: AuthUserContext) {
        const orderRows = await this.dataSource.query(
        `SELECT "id", "customer_id", "order_number", "status"
            FROM "orders"."orders"
            WHERE "id" = $1`,
        [orderId],
        );

        if (orderRows.length === 0) {
        throw new NotFoundException(`Orden ${orderId} no encontrada`);
        }

        const order = orderRows[0];
        const isStaff = user.roles.some((r) =>
        ['ADMIN', 'FINANCE', 'OPERATOR', 'SUPPORT'].includes(r),
        );

        if (!isStaff && order.customer_id !== user.id) {
        throw new ForbiddenException('No tienes autorización para ver la factura de esta orden');
        }

        const invoiceRows = await this.dataSource.query(
        `SELECT * FROM "billing"."invoices" WHERE "order_id" = $1`,
        [orderId],
        );

        if (invoiceRows.length === 0) {
        throw new NotFoundException(`No existe registro fiscal asociado a la orden ${orderId}`);
        }

        return this.mapInvoice(invoiceRows[0]);
    }

    async getInvoiceXml(orderId: string, user: AuthUserContext): Promise<string> {
        const invoice = await this.getInvoiceByOrderId(orderId, user);
        if (!invoice.xml) {
        throw new NotFoundException('El XML aún no ha sido generado o certificado');
        }
        return invoice.xml;
    }

    async listInvoices(filters: {
        orderNumber?: string;
        status?: string;
        startDate?: string;
        endDate?: string;
        page?: number;
        limit?: number;
    }) {
        const page = Math.max(Number(filters.page) || 1, 1);
        const limit = Math.min(Math.max(Number(filters.limit) || 20, 1), 100);
        const offset = (page - 1) * limit;

        const conditions: string[] = [];
        const params: any[] = [];
        let pIdx = 1;

        if (filters.status) {
        conditions.push(`i."status" = $${pIdx++}`);
        params.push(filters.status);
        }
        if (filters.orderNumber) {
        conditions.push(`o."order_number" ILIKE $${pIdx++}`);
        params.push(`%${filters.orderNumber}%`);
        }
        if (filters.startDate) {
        conditions.push(`i."created_at" >= $${pIdx++}`);
        params.push(filters.startDate);
        }
        if (filters.endDate) {
        conditions.push(`i."created_at" <= $${pIdx++}`);
        params.push(filters.endDate);
        }

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

        const countRes = await this.dataSource.query(
        `SELECT count(*) as total
            FROM "billing"."invoices" i
            JOIN "orders"."orders" o ON o."id" = i."order_id"
            ${whereClause}`,
        params,
        );
        const total = parseInt(countRes[0]?.total || '0', 10);

        const rows = await this.dataSource.query(
        `SELECT i.*, o."order_number"
            FROM "billing"."invoices" i
            JOIN "orders"."orders" o ON o."id" = i."order_id"
            ${whereClause}
            ORDER BY i."created_at" DESC
            LIMIT $${pIdx++} OFFSET $${pIdx++}`,
        [...params, limit, offset],
        );

        return {
        items: rows.map((r: any) => ({
            ...this.mapInvoice(r),
            orderNumber: r.order_number,
        })),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        };
    }

    async getInvoiceDetail(invoiceId: string) {
        const rows = await this.dataSource.query(
        `SELECT i.*, o."order_number"
            FROM "billing"."invoices" i
            JOIN "orders"."orders" o ON o."id" = i."order_id"
            WHERE i."id" = $1`,
        [invoiceId],
        );

        if (rows.length === 0) {
        throw new NotFoundException(`Factura ${invoiceId} no encontrada`);
        }

        const invoice = rows[0];

        const attempts = await this.dataSource.query(
        `SELECT * FROM "billing"."invoice_attempts"
            WHERE "invoice_id" = $1
            ORDER BY "attempt_number" ASC`,
        [invoiceId],
        );

        return {
        ...this.mapInvoice(invoice),
        orderNumber: invoice.order_number,
        attemptsHistory: attempts.map((a: any) => ({
            id: a.id,
            attemptNumber: a.attempt_number,
            status: a.status,
            requestPayload: a.request_payload,
            responsePayload: a.response_payload,
            errorMessage: a.error_message,
            createdAt: a.created_at,
        })),
        };
    }

    async retryInvoice(invoiceId: string, actorId: string) {
        const rows = await this.dataSource.query(
        `SELECT * FROM "billing"."invoices" WHERE "id" = $1`,
        [invoiceId],
        );

        if (rows.length === 0) {
        throw new NotFoundException(`Factura ${invoiceId} no encontrada`);
        }

        const invoice = rows[0];

        if (invoice.status === 'CERTIFIED') {
        throw new BadRequestException('No se puede reintentar una factura ya certificada');
        }

        const newIdempotencyKey = `retry-${invoice.id}-${Date.now()}`;

        await this.dataSource.transaction(async (manager) => {
        await manager.query(
            `UPDATE "billing"."invoices"
                SET "status" = 'PENDING',
                    "idempotency_key" = $1,
                    "rejection_reason" = NULL,
                    "updated_at" = now()
            WHERE "id" = $2`,
            [newIdempotencyKey, invoiceId],
        );

        const payload: InvoiceGenerationJobPayload = {
            invoiceId: invoice.id,
            orderId: invoice.order_id,
            customerId: invoice.customer_id,
            taxId: invoice.tax_id,
            customerName: invoice.customer_name,
            totalAmount: invoice.total_amount,
            currency: invoice.currency,
            idempotencyKey: newIdempotencyKey,
        };

        await this.outboxService.enqueue(manager, {
            jobType: INVOICE_GENERATION_JOB_TYPE,
            aggregateType: 'INVOICE',
            aggregateId: invoice.id,
            payloadVersion: 1,
            payload: { ...payload },
            deduplicationKey: `invoice-retry:${invoice.id}:${Date.now()}`,
            correlationId: `retry-by-${actorId}`,
        });
        });

        return {
        success: true,
        message: 'Reintento de facturación encolado satisfactoriamente',
        invoiceId,
        };
    }

    private mapInvoice(row: any) {
        return {
        id: row.id,
        orderId: row.order_id,
        customerId: row.customer_id,
        taxId: row.tax_id,
        customerName: row.customer_name,
        series: row.series,
        documentNumber: row.document_number,
        authorizationNumber: row.authorization_number,
        xml: row.xml,
        hash: row.hash,
        status: row.status,
        totalAmount: row.total_amount,
        currency: row.currency,
        rejectionReason: row.rejection_reason,
        rawResponse: row.raw_response,
        attempts: row.attempts,
        certifiedAt: row.certified_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        };
    }
}
