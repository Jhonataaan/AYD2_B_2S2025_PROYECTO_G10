import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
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

    const mockManager = { query: vi.fn().mockResolvedValue(undefined) };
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

  it('updates shipment to INCIDENT when LogiExpress rejects shipment', async () => {
    const mockAdapter = (handler as any).logiexpressAdapter;
    vi.spyOn(mockAdapter, 'createShipment').mockResolvedValueOnce({
      externalShipmentId: '',
      trackingCode: '',
      status: 'REJECTED',
      reason: 'Dirección fuera de cobertura departamental',
    });

    const mockManager = { query: vi.fn().mockResolvedValue(undefined) };
    mockDataSource.transaction.mockImplementationOnce(async (cb: any) => cb(mockManager));

    await handler.handle(validJob, { signal: new AbortController().signal });

    expect(mockManager.query.mock.calls[0]?.[0]).toContain('UPDATE "logistics"."shipments"');
    expect(mockManager.query.mock.calls[0]?.[1]?.[0]).toBe(
      'Dirección fuera de cobertura departamental',
    );
  });
});
