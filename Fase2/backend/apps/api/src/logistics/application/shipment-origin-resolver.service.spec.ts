import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { ShipmentOriginResolverService } from './shipment-origin-resolver.service.js';

describe('ShipmentOriginResolverService', () => {
  let service: ShipmentOriginResolverService;
  let mockDataSource: { query: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockDataSource = {
      query: vi.fn(),
    };
    service = new ShipmentOriginResolverService(
      mockDataSource as unknown as DataSource,
    );
  });

  it('assigns customer chosen store directly when method is PICKUP', async () => {
    mockDataSource.query.mockResolvedValueOnce([
      { id: 'STORE-05', name: 'Tienda Pradera', type: 'STORE' },
    ]);

    const result = await service.resolveOrigin({
      method: 'PICKUP',
      targetStoreId: 'STORE-05',
      items: [{ skuId: 'sku-1', quantity: 2 }],
    });

    expect(result.originLocationId).toBe('STORE-05');
    expect(result.originLocationName).toBe('Tienda Pradera');
    expect(result.audit.method).toBe('PICKUP');
    expect(result.audit.decisionReason).toContain('recogida en tienda física');
  });

  it('prioritizes Distribution Centers (DC) over retail stores (STORE) for DELIVERY with full stock', async () => {
    // 1. Locations query
    mockDataSource.query.mockResolvedValueOnce([
      { id: 'DC-01', name: 'Centro de Distribución Central', type: 'DC' },
      { id: 'STORE-01', name: 'Tienda Central', type: 'STORE' },
    ]);

    // 2. Balances query: both have stock
    mockDataSource.query.mockResolvedValueOnce([
      { sku_id: 'sku-1', location_id: 'DC-01', physical: 50, reserved: 0 },
      { sku_id: 'sku-1', location_id: 'STORE-01', physical: 50, reserved: 0 },
    ]);

    const result = await service.resolveOrigin({
      method: 'DELIVERY',
      department: 'GUATEMALA',
      items: [{ skuId: 'sku-1', quantity: 5 }],
    });

    expect(result.originLocationId).toBe('DC-01');
    expect(result.audit.evaluatedCandidates[0].score).toBeGreaterThan(
      result.audit.evaluatedCandidates[1].score,
    );
    expect(result.audit.splitShipmentPolicy).toContain('Fulfillment consolidado');
  });

  it('selects proximity DC-02 for western department (e.g. Quetzaltenango)', async () => {
    mockDataSource.query.mockResolvedValueOnce([
      { id: 'DC-01', name: 'CD Central', type: 'DC' },
      { id: 'DC-02', name: 'CD Occidente', type: 'DC' },
    ]);

    mockDataSource.query.mockResolvedValueOnce([
      { sku_id: 'sku-1', location_id: 'DC-01', physical: 100, reserved: 0 },
      { sku_id: 'sku-1', location_id: 'DC-02', physical: 100, reserved: 0 },
    ]);

    const result = await service.resolveOrigin({
      method: 'DELIVERY',
      department: 'QUETZALTENANGO',
      items: [{ skuId: 'sku-1', quantity: 2 }],
    });

    expect(result.originLocationId).toBe('DC-02');
  });

  it('documents split shipment decision when no single location covers 100% of items', async () => {
    mockDataSource.query.mockResolvedValueOnce([
      { id: 'DC-01', name: 'CD Central', type: 'DC' },
      { id: 'STORE-01', name: 'Tienda 1', type: 'STORE' },
    ]);

    // DC-01 only has sku-1, STORE-01 only has sku-2
    mockDataSource.query.mockResolvedValueOnce([
      { sku_id: 'sku-1', location_id: 'DC-01', physical: 10, reserved: 0 },
      { sku_id: 'sku-2', location_id: 'STORE-01', physical: 10, reserved: 0 },
    ]);

    const result = await service.resolveOrigin({
      method: 'DELIVERY',
      department: 'GUATEMALA',
      items: [
        { skuId: 'sku-1', quantity: 5 },
        { skuId: 'sku-2', quantity: 5 },
      ],
    });

    expect(result.audit.splitShipmentPolicy).toContain('Decisión de envío dividido');
  });
});
