import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import {
  INVOICE_GENERATION_JOB_TYPE,
  type InventoryFulfillmentPort,
  type InvoiceGenerationJobPayload,
} from '@sgo/contracts';
import { OutboxJobError, type OutboxJobMessage } from '@sgo/outbox';
import { InvoiceGenerationHandler } from './invoice-generation.handler.js';

const payload: InvoiceGenerationJobPayload = {
  invoiceId: '00000000-0000-4000-8000-000000000001',
  orderId: '00000000-0000-4000-8000-000000000002',
  customerId: '00000000-0000-4000-8000-000000000003',
  taxId: 'CF',
  customerName: 'CONSUMIDOR FINAL',
  totalAmount: '100.00',
  currency: 'GTQ',
  idempotencyKey: 'invoice-1',
};

const job: OutboxJobMessage = {
  id: '00000000-0000-4000-8000-000000000004',
  jobType: INVOICE_GENERATION_JOB_TYPE,
  aggregateType: 'INVOICE',
  aggregateId: payload.invoiceId,
  payloadVersion: 1,
  payload: { ...payload },
  deduplicationKey: 'invoice-gen:1',
  correlationId: 'correlation-1',
  attemptCount: 1,
  attemptsInCycle: 1,
};

function makeHandler() {
  const dataSource = {
    query: vi.fn().mockResolvedValue([]),
    transaction: vi.fn(),
  };
  const fulfillment = {
    fulfill: vi.fn().mockResolvedValue({
      reservationId: 'reservation-1',
      alreadyFulfilled: false,
      items: [{ movementId: 'movement-1' }],
    }),
  };
  const configService = new ConfigService({
    SAT_BASE_URL: 'http://sat:3000',
    SAT_HTTP_TIMEOUT_MS: '1000',
  });
  const handler = new InvoiceGenerationHandler(
    dataSource as unknown as DataSource,
    configService,
    fulfillment as unknown as InventoryFulfillmentPort,
  );
  return { dataSource, handler, fulfillment };
}

function givenCertifiedResponse(handler: InvoiceGenerationHandler): void {
  const satAdapter = (
    handler as unknown as {
      satAdapter: { certify: (request: unknown) => Promise<unknown> };
    }
  ).satAdapter;
  vi.spyOn(satAdapter, 'certify').mockResolvedValue({
    status: 'CERTIFIED',
    series: 'F001',
    documentNumber: '1',
    authorizationCode: 'AUTH-1',
    hash: 'HASH-1',
  });
}

function givenPickupShipmentCreation(dataSource: {
  transaction: ReturnType<typeof vi.fn>;
}) {
  const manager = {
    query: vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          method: 'STORE_PICKUP',
          store_location_id: 'STORE-05',
          reservation_id: 'reservation-1',
          recipient_name: 'Cliente',
          phone: '5550000',
        },
      ])
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce([
        { id: 'item-1', sku_id: 'sku-1', sku_code: 'SKU-1', quantity: 1 },
      ])
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined),
  };
  dataSource.transaction.mockImplementationOnce(async (callback: any) =>
    callback(manager),
  );
  return manager;
}

describe('InvoiceGenerationHandler', () => {
  it('rechaza payloads con campos no permitidos', async () => {
    const { dataSource, handler } = makeHandler();

    await expect(
      handler.handle(
        { ...job, payload: { ...payload, secret: 'value' } },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_JOB_PAYLOAD' });

    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('rechaza un payload ausente sin ejecutar consultas', async () => {
    const { dataSource, handler } = makeHandler();

    await expect(
      handler.handle(
        { ...job, payload: null as never },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_JOB_PAYLOAD' });

    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('rechaza versiones de payload no soportadas', async () => {
    const { dataSource, handler } = makeHandler();

    await expect(
      handler.handle(
        { ...job, payloadVersion: 2 },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_PAYLOAD_VERSION' });

    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('clasifica el timeout del SAT con el código de reintento del Outbox', async () => {
    const { handler } = makeHandler();
    const satAdapter = (
      handler as unknown as {
        satAdapter: { certify: (request: unknown) => Promise<unknown> };
      }
    ).satAdapter;
    vi.spyOn(satAdapter, 'certify').mockResolvedValue({
      status: 'PENDING',
      reason: 'Timeout waiting for SAT response',
    });

    await expect(
      handler.handle(job, { signal: new AbortController().signal }),
    ).rejects.toEqual(new OutboxJobError('PROVIDER_TIMEOUT'));
  });

  it('descuenta la reserva al preparar una recogida en tienda', async () => {
    const { dataSource, handler, fulfillment } = makeHandler();
    givenCertifiedResponse(handler);
    givenPickupShipmentCreation(dataSource);

    await handler.handle(job, { signal: new AbortController().signal });

    expect(fulfillment.fulfill).toHaveBeenCalledWith(
      'reservation-1',
      { correlationId: 'correlation-1' },
      { systemActor: 'worker:invoice-generation' },
    );
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining("'{inventoryFulfillment}'"),
      [expect.stringContaining('FULFILLED'), expect.any(String)],
    );
  });

  it('reintenta fulfillment de una recogida ya preparada sin duplicar el OUTBOUND', async () => {
    const { dataSource, handler, fulfillment } = makeHandler();
    givenCertifiedResponse(handler);
    fulfillment.fulfill.mockResolvedValueOnce({
      reservationId: 'reservation-1',
      alreadyFulfilled: true,
      items: [{ movementId: 'movement-1' }],
    });
    const manager = {
      query: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce([
          {
            id: 'shipment-1',
            method: 'PICKUP',
            status: 'PREPARING',
            reservation_id: 'reservation-1',
          },
        ]),
    };
    dataSource.transaction.mockImplementationOnce(async (callback: any) =>
      callback(manager),
    );

    await handler.handle(job, { signal: new AbortController().signal });

    expect(fulfillment.fulfill).toHaveBeenCalledTimes(1);
    expect(fulfillment.fulfill).toHaveBeenCalledWith(
      'reservation-1',
      { correlationId: 'correlation-1' },
      { systemActor: 'worker:invoice-generation' },
    );
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining("'{inventoryFulfillment}'"),
      [expect.stringContaining('ALREADY_FULFILLED'), 'shipment-1'],
    );
  });

  it('lanza error de handler si falla OUTBOUND para que Outbox reprograme el job', async () => {
    const { dataSource, handler, fulfillment } = makeHandler();
    givenCertifiedResponse(handler);
    givenPickupShipmentCreation(dataSource);
    fulfillment.fulfill.mockRejectedValueOnce(new Error('Fallo temporal de inventario'));

    await expect(
      handler.handle(job, { signal: new AbortController().signal }),
    ).rejects.toMatchObject({ code: 'HANDLER_ERROR' });
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining("'{inventoryFulfillment}'"),
      [expect.stringContaining('FAILED'), expect.any(String)],
    );
  });
});
