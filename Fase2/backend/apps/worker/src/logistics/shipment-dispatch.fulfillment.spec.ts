import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { InventoryFulfillmentPort } from '@sgo/contracts';
import type { OutboxJobMessage } from '@sgo/outbox';
import { ShipmentDispatchHandler } from './shipment-dispatch.handler.js';

/**
 * SGO2-12: conexión del despacho con InventoryFulfillmentPort (OUTBOUND real).
 * Separado de shipment-dispatch.handler.spec.ts para no tocar las pruebas de
 * logística existentes.
 */
describe('ShipmentDispatchHandler → InventoryFulfillmentPort', () => {
  let handler: ShipmentDispatchHandler;
  let dataSource: { query: ReturnType<typeof vi.fn>; transaction: ReturnType<typeof vi.fn> };
  let fulfillment: { fulfill: ReturnType<typeof vi.fn> };

  const job: OutboxJobMessage = {
    id: 'job-1',
    jobType: 'SHIPMENT_DISPATCH',
    aggregateType: 'SHIPMENT',
    aggregateId: 'ship-1',
    payload: {
      shipmentId: 'ship-1',
      orderId: 'ord-1',
      originLocationId: 'DC-01',
      recipientName: 'Cliente',
      address: 'Zona 10',
      phone: '5550000',
      idempotencyKey: 'IDEM-1',
      correlationId: 'CORR-1',
    },
    payloadVersion: 1,
    deduplicationKey: 'shipment-dispatch:ship-1',
    correlationId: 'CORR-1',
    attemptCount: 1,
    attemptsInCycle: 1,
  };

  function metadataWrite(): Record<string, unknown> | undefined {
    const call = dataSource.query.mock.calls.find(([sql]) => String(sql).includes('{inventoryFulfillment}'));
    return call ? JSON.parse(call[1][0]) : undefined;
  }

  function givenGuide(status: 'CREATED' | 'REJECTED') {
    const adapter = (handler as any).logiexpressAdapter;
    vi.spyOn(adapter, 'createShipment').mockResolvedValueOnce({
      externalShipmentId: 'ext-1',
      trackingCode: 'LOGI-1',
      status,
      reason: status === 'REJECTED' ? 'Sin cobertura' : undefined,
    });
    const manager = {
      query: vi.fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce([{ id: 'tracking-event-1' }]),
    };
    dataSource.transaction.mockImplementation(async (cb: any) => cb(manager));
  }

  beforeEach(() => {
    dataSource = { query: vi.fn(), transaction: vi.fn() };
    fulfillment = { fulfill: vi.fn() };
    handler = new ShipmentDispatchHandler(
      dataSource as unknown as DataSource,
      { get: vi.fn() } as unknown as ConfigService,
      fulfillment as unknown as InventoryFulfillmentPort,
    );
  });

  it('al emitirse la guía despacha la reserva de la orden con el actor de sistema', async () => {
    givenGuide('CREATED');
    dataSource.query.mockImplementation(async (sql: string) =>
      sql.includes('"reservation_id"') ? [{ reservation_id: 'res-1' }] : undefined,
    );
    fulfillment.fulfill.mockResolvedValue({
      reservationId: 'res-1',
      alreadyFulfilled: false,
      items: [{ movementId: 'mov-1' }],
    });

    await handler.handle(job, { signal: new AbortController().signal });

    expect(fulfillment.fulfill).toHaveBeenCalledWith(
      'res-1',
      { correlationId: 'CORR-1' },
      { systemActor: 'worker:shipment-dispatch' },
    );
    expect(metadataWrite()).toMatchObject({ status: 'FULFILLED', reservationId: 'res-1', movementIds: ['mov-1'] });
  });

  it('un fallo de fulfill() no rompe el despacho: no lanza y queda auditado en metadata', async () => {
    givenGuide('CREATED');
    dataSource.query.mockImplementation(async (sql: string) =>
      sql.includes('"reservation_id"') ? [{ reservation_id: 'res-1' }] : undefined,
    );
    fulfillment.fulfill.mockRejectedValue(new Error('saldo no cubre la reserva (FULFILLMENT_BALANCE_MISMATCH)'));

    await expect(handler.handle(job, { signal: new AbortController().signal })).resolves.toBeUndefined();

    expect(metadataWrite()).toMatchObject({
      status: 'FAILED',
      reservationId: 'res-1',
      error: 'saldo no cubre la reserva (FULFILLMENT_BALANCE_MISMATCH)',
    });
  });

  it('reintento del job sobre una reserva ya despachada queda como ALREADY_FULFILLED', async () => {
    givenGuide('CREATED');
    dataSource.query.mockImplementation(async (sql: string) =>
      sql.includes('"reservation_id"') ? [{ reservation_id: 'res-1' }] : undefined,
    );
    fulfillment.fulfill.mockResolvedValue({ reservationId: 'res-1', alreadyFulfilled: true, items: [] });

    await handler.handle(job, { signal: new AbortController().signal });

    expect(metadataWrite()).toMatchObject({ status: 'ALREADY_FULFILLED' });
  });

  it('orden sin reserva: no llama a fulfill() y lo deja registrado', async () => {
    givenGuide('CREATED');
    dataSource.query.mockImplementation(async (sql: string) =>
      sql.includes('"reservation_id"') ? [{ reservation_id: null }] : undefined,
    );

    await handler.handle(job, { signal: new AbortController().signal });

    expect(fulfillment.fulfill).not.toHaveBeenCalled();
    expect(metadataWrite()).toMatchObject({ status: 'SKIPPED_NO_RESERVATION' });
  });

  it('guía rechazada por LogiExpress: no descuenta inventario', async () => {
    givenGuide('REJECTED');

    await handler.handle(job, { signal: new AbortController().signal });

    expect(fulfillment.fulfill).not.toHaveBeenCalled();
    expect(metadataWrite()).toBeUndefined();
  });
});
