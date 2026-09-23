import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  INVOICE_GENERATION_JOB_TYPE,
  type FiscalDocumentRequest,
  type FiscalDocumentResult,
  type InvoiceGenerationJobPayload,
} from '@sgo/contracts';
import {
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { SatHttpAdapter } from '../../../../apps/api/src/admin/sat-simulator/adapters/sat-http.adapter.js';

@Injectable()
export class InvoiceGenerationHandler implements OutboxJobHandler {
  readonly jobType = INVOICE_GENERATION_JOB_TYPE;
  private readonly logger = new Logger(InvoiceGenerationHandler.name);
  private readonly satAdapter: SatHttpAdapter;

  constructor(
    private readonly dataSource: DataSource,
    configService: ConfigService,
  ) {
    this.satAdapter = new SatHttpAdapter(configService);
  }

  async handle(
    job: OutboxJobMessage,
    _context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = this.parsePayload(job);
    this.logger.log(
      `Procesando certificación fiscal para factura ${payload.invoiceId} (Orden ${payload.orderId})`,
    );

    // 1. Obtener items de la orden para construir el DTE
    const items = await this.dataSource.query(
      `SELECT "sku", "product_name", "quantity", "unit_price_amount", "subtotal_amount"
         FROM "orders"."order_items"
        WHERE "order_id" = $1`,
      [payload.orderId],
    );

    // 2. Construir XML demostrativo
    const xml = this.buildDemoDteXml(payload, items);

    // 3. Registrar estado SENT e incrementar contador de intentos
    await this.dataSource.query(
      `UPDATE "billing"."invoices"
          SET "status" = 'SENT',
              "xml" = $1,
              "attempts" = "attempts" + 1,
              "updated_at" = now()
        WHERE "id" = $2`,
      [xml, payload.invoiceId],
    );

    await this.dataSource.query(
      `INSERT INTO "billing"."invoice_attempts" (
         "invoice_id", "attempt_number", "status", "request_payload"
       ) VALUES ($1, (SELECT "attempts" FROM "billing"."invoices" WHERE "id" = $1), 'SENT', $2)`,
      [payload.invoiceId, JSON.stringify({ xml, idempotencyKey: payload.idempotencyKey })],
    );

    // 4. Invocar el SAT Adapter con FiscalDocumentRequest
    const certRequest: FiscalDocumentRequest = {
      orderId: payload.orderId,
      customerTaxId: payload.taxId,
      total: {
        amountMinor: Math.round(Number(payload.totalAmount) * 100),
        currency: payload.currency,
      },
      xml,
      idempotencyKey: payload.idempotencyKey,
    };

    const result: FiscalDocumentResult = await this.satAdapter.certify(certRequest);

    if (result.status === 'CERTIFIED') {
      this.logger.log(
        `Factura ${payload.invoiceId} CERTIFICADA: ${result.series}-${result.documentNumber} (${result.authorizationCode})`,
      );

      await this.dataSource.transaction(async (manager) => {
        await manager.query(
          `UPDATE "billing"."invoices"
              SET "status" = 'CERTIFIED',
                  "series" = $1,
                  "document_number" = $2,
                  "authorization_number" = $3,
                  "hash" = $4,
                  "certified_at" = now(),
                  "raw_response" = $5,
                  "updated_at" = now()
            WHERE "id" = $6`,
          [
            result.series,
            result.documentNumber,
            result.authorizationCode,
            result.hash,
            JSON.stringify(result),
            payload.invoiceId,
          ],
        );

        // Desbloquear la orden: PENDING_FISCAL -> CONFIRMED
        await manager.query(
          `UPDATE "orders"."orders"
              SET "status" = 'CONFIRMED', "updated_at" = now()
            WHERE "id" = $1 AND "status" = 'PENDING_FISCAL'`,
          [payload.orderId],
        );

        await manager.query(
            `INSERT INTO "orders"."order_status_history" (
               "id", "order_id", "previous_status", "new_status", "actor_id",
               "actor_role", "reason", "correlation_id"
             ) VALUES (gen_random_uuid(), $1, 'PENDING_FISCAL', 'CONFIRMED', 'SYSTEM', 'SYSTEM', $2, $3)`,
            [
              payload.orderId,
              `Factura fiscal certificada (${result.series}-${result.documentNumber}). Orden lista para preparación y despacho.`,
              job.correlationId ?? payload.idempotencyKey ?? payload.orderId,
            ],
        );


      });
    } else if (result.status === 'REJECTED') {
      this.logger.warn(`Factura ${payload.invoiceId} RECHAZADA: ${result.reason}`);

      await this.dataSource.query(
        `UPDATE "billing"."invoices"
            SET "status" = 'REJECTED',
                "rejection_reason" = $1,
                "raw_response" = $2,
                "updated_at" = now()
          WHERE "id" = $3`,
        [result.reason, JSON.stringify(result), payload.invoiceId],
      );
    } else {
      this.logger.warn(
        `Factura ${payload.invoiceId} demorada/timeout. Se reintentará con backoff vía Outbox.`,
      );
      throw new OutboxJobError('PROVIDER_TIMEOUT');
    }
  }

  private parsePayload(job: OutboxJobMessage): InvoiceGenerationJobPayload {
    const raw = job.payload;
    if (job.payloadVersion !== 1) {
      throw new OutboxJobError('UNSUPPORTED_PAYLOAD_VERSION');
    }
    if (!raw || typeof raw !== 'object') {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }
    if (
      job.jobType !== this.jobType ||
      job.aggregateType !== 'INVOICE' ||
      Object.keys(raw).length !== 8 ||
      !isUuid(raw.invoiceId) ||
      raw.invoiceId !== job.aggregateId ||
      !isUuid(raw.orderId) ||
      !isUuid(raw.customerId) ||
      !isNonEmptyString(raw.taxId) ||
      !isNonEmptyString(raw.customerName) ||
      !isNonEmptyString(raw.totalAmount) ||
      !isNonEmptyString(raw.currency) ||
      !isNonEmptyString(raw.idempotencyKey)
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    return {
      invoiceId: raw.invoiceId,
      orderId: raw.orderId,
      customerId: raw.customerId,
      taxId: raw.taxId,
      customerName: raw.customerName,
      totalAmount: raw.totalAmount,
      currency: raw.currency,
      idempotencyKey: raw.idempotencyKey,
    };
  }

  private buildDemoDteXml(payload: InvoiceGenerationJobPayload, items: any[]): string {
    const itemsXml = (items || [])
      .map(
        (it, idx) => `
    <Item Linea="${idx + 1}">
      <SKU>${it.sku}</SKU>
      <Descripcion>${it.product_name}</Descripcion>
      <Cantidad>${it.quantity}</Cantidad>
      <PrecioUnitario>${it.unit_price_amount}</PrecioUnitario>
      <Subtotal>${it.subtotal_amount}</Subtotal>
    </Item>`,
      )
      .join('');

    return `<?xml version="1.0" encoding="UTF-8"?>
<DTE Version="0.1">
  <DatosEmision>
    <Emisor NIT="99887766" Nombre="SGO-LOGIC S.A."/>
    <Receptor NIT="${payload.taxId}" Nombre="${payload.customerName}"/>
    <Totales Moneda="${payload.currency}" GranTotal="${payload.totalAmount}"/>
  </DatosEmision>
  <Items>${itemsXml}
  </Items>
</DTE>`;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
