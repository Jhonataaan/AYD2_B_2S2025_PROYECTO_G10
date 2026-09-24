import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { InventoryFulfillmentPort } from '@sgo/contracts';
import { OutboxJobError, type OutboxJobMessage } from '@sgo/outbox';
import { ShipmentDispatchHandler } from './shipment-dispatch.handler.js';

describe('ShipmentDispatchHandler', () => {
  let handler: ShipmentDispatchHandler;
  let mockDataSource: { query: ReturnType<typeof vi.fn>; transaction: ReturnType<typeof vi.fn> };
  let mockConfigService: { get: ReturnType<typeof vi.fn> };

  const validPayload = {
    shipmentId: 'ship-uuid-1',
    orderId: 'ord-uuid-1',
    originLocationId: 'DC-01',
    recipientName: 'Carlos Gomez',
    address: 'Diagonal 6 10-01, Zona 10',
    phone: '5559876',
    idempotencyKey: 'IDEM-1',
    correlationId: 'CORR-1',
  };

  const validJob: OutboxJobMessage = {
    id: 'job-1',
    jobType: 'SHIPMENT_DISPATCH',
    aggregateType: 'SHIPMENT',
    aggregateId: 'ship-uuid-1',
    payload: validPayload,
    payloadVersion: 1,
    deduplicationKey: 'shipment-dispatch:ship-uuid-1',
    correlationId: 'CORR-1',
    attemptCount: 1,
    attemptsInCycle: 1,
  };

  beforeEach(() => {
    mockDataSource = {
      query: vi.fn(),
      transaction: vi.fn(),
    };
    mockConfigService = {
      get: vi.fn().mockImplementation((key: string) => {
        if (key === 'LOGIEXPRESS_BASE_URL') return 'http://logiexpress:3000';
        if (key === 'LOGIEXPRESS_TIMEOUT_MS') return '5000';
        return undefined;
      }),
    };

    handler = new ShipmentDispatchHandler(
      mockDataSource as unknown as DataSource,
      mockConfigService as unknown as ConfigService,
    );
  });

  it('updates shipment to PREPARING and records tracking event on CREATED response', async () => {
    // Mock the adapter inside handler
    const mockAdapter = (handler as any).logiexpressAdapter;
    vi.spyOn(mockAdapter, 'createShipment').mockResolvedValueOnce({
      externalShipmentId: 'ext-ship-1',
      trackingCode: 'LOGI-998877',
      status: 'CREATED',
    });

    const mockManager = {
      query: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce([{ id: 'tracking-event-1' }]),
    };
    mockDataSource.transaction.mockImplementationOnce(async (cb: any) => cb(mockManager));

    await handler.handle(validJob, { signal: new AbortController().signal });

    expect(mockDataSource.transaction).toHaveBeenCalled();
    expect(mockManager.query).toHaveBeenCalledTimes(2);
    expect(mockManager.query.mock.calls[0]?.[0]).toContain('UPDATE "logistics"."shipments"');
    expect(mockManager.query.mock.calls[0]?.[1]).toEqual([
      'LOGI-998877',
      'ext-ship-1',
      'ship-uuid-1',
    ]);
  });

  it('throws OutboxJobError with PROVIDER_TIMEOUT when adapter fails or times out', async () => {
    const mockAdapter = (handler as any).logiexpressAdapter;
    vi.spyOn(mockAdapter, 'createShipment').mockRejectedValueOnce(
      new Error('Timeout al comunicarse con LogiExpress tras 5000ms.'),
    );

    mockDataSource.query.mockResolvedValueOnce(undefined);

    await expect(
      handler.handle(validJob, { signal: new AbortController().signal }),
    ).rejects.toThrow(OutboxJobError);

    expect(mockDataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE "logistics"."shipments"'),
      expect.arrayContaining(['ship-uuid-1']),
    );
  });

  it('no clasifica como timeout del proveedor un fallo al persistir el tracking', async () => {
    const mockAdapter = (handler as any).logiexpressAdapter;
    vi.spyOn(mockAdapter, 'createShipment').mockResolvedValueOnce({
      externalShipmentId: 'ext-ship-1',
      trackingCode: 'LOGI-998877',
      status: 'CREATED',
    });
    const persistenceError = new Error('No se pudo persistir el evento de tracking');
    const mockManager = {
      query: vi.fn()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(persistenceError),
    };
    mockDataSource.transaction.mockImplementationOnce(async (callback: any) =>
      callback(mockManager),
    );

    await expect(
      handler.handle(validJob, { signal: new AbortController().signal }),
    ).rejects.toBe(persistenceError);
    expect(mockDataSource.query).not.toHaveBeenCalled();
  });

  it('updates shipment to INCIDENT when LogiExpress rejects shipment', async () => {
    const mockAdapter = (handler as any).logiexpressAdapter;
    vi.spyOn(mockAdapter, 'createShipment').mockResolvedValueOnce({
      externalShipmentId: '',
      trackingCode: '',
      status: 'REJECTED',
      reason: 'Dirección fuera de cobertura departamental',
    });

    const mockManager = {
      query: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce([{ id: 'tracking-event-1' }]),
    };
    mockDataSource.transaction.mockImplementationOnce(async (cb: any) => cb(mockManager));

    await handler.handle(validJob, { signal: new AbortController().signal });

    expect(mockManager.query.mock.calls[0]?.[0]).toContain('UPDATE "logistics"."shipments"');
    expect(mockManager.query.mock.calls[0]?.[1]?.[0]).toBe(
      'Dirección fuera de cobertura departamental',
    );
  });

  it('reutiliza el tracking existente y continúa fulfillment en un reintento', async () => {
    const fulfillment = {
      fulfill: vi.fn().mockResolvedValue({
        reservationId: 'reservation-1',
        alreadyFulfilled: true,
        items: [],
      }),
    } as unknown as InventoryFulfillmentPort;
    handler = new ShipmentDispatchHandler(
      mockDataSource as unknown as DataSource,
      mockConfigService as unknown as ConfigService,
      fulfillment,
    );
    const mockAdapter = (handler as any).logiexpressAdapter;
    vi.spyOn(mockAdapter, 'createShipment').mockResolvedValueOnce({
      externalShipmentId: 'ext-ship-1',
      trackingCode: 'LOGI-998877',
      status: 'CREATED',
    });

    const existingEvent = {
      shipment_id: 'ship-uuid-1',
      status: 'PREPARING',
      location: 'DC-01',
      description:
        'Guía emitida con LogiExpress (LOGI-998877). Paquete en preparación.',
    };
    const mockManager = {
      query: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([existingEvent]),
    };
    mockDataSource.transaction.mockImplementationOnce(
      async (callback: any) => callback(mockManager),
    );
    mockDataSource.query
      .mockResolvedValueOnce([{ reservation_id: 'reservation-1' }])
      .mockResolvedValueOnce(undefined);

    await handler.handle(validJob, { signal: new AbortController().signal });

    expect(mockManager.query.mock.calls[1]?.[0]).toContain(
      'ON CONFLICT ("event_id") DO NOTHING',
    );
    expect(mockManager.query.mock.calls[2]?.[0]).toContain(
      'SELECT "shipment_id", "status", "location", "description"',
    );
    expect(fulfillment.fulfill).toHaveBeenCalledWith(
      'reservation-1',
      { correlationId: 'CORR-1' },
      { systemActor: 'worker:shipment-dispatch' },
    );
  });

  it('no acepta un event_id existente asociado a otro despacho', async () => {
    const mockAdapter = (handler as any).logiexpressAdapter;
    vi.spyOn(mockAdapter, 'createShipment').mockResolvedValueOnce({
      externalShipmentId: 'ext-ship-1',
      trackingCode: 'LOGI-998877',
      status: 'CREATED',
    });

    const mockManager = {
      query: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          {
            shipment_id: 'another-shipment',
            status: 'PREPARING',
            location: 'DC-01',
            description:
              'Guía emitida con LogiExpress (LOGI-998877). Paquete en preparación.',
          },
        ]),
    };
    mockDataSource.transaction.mockImplementationOnce(
      async (callback: any) => callback(mockManager),
    );

    await expect(
      handler.handle(validJob, { signal: new AbortController().signal }),
    ).rejects.toMatchObject({ code: 'HANDLER_ERROR' });
    expect(mockDataSource.query).not.toHaveBeenCalled();
  });
});
