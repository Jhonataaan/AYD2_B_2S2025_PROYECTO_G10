import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InventorySeedService } from './inventory-seed.service.js';

function createConfig(values: Record<string, string>) {
  return {
    get: (key: string, defaultValue?: string) => values[key] ?? defaultValue,
    getOrThrow: (key: string) => {
      const value = values[key];
      if (!value) throw new Error(`Falta ${key}`);
      return value;
    },
  } as never;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('InventorySeedService', () => {
  beforeEach(() => vi.unstubAllGlobals());

  it('carga en tiendas y centros activos con claves idempotentes por ubicación', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.endsWith('/auth/login')) {
          return jsonResponse({ accessToken: 'token-demo' });
        }
        if (url.includes('/products?page=1')) {
          return jsonResponse({ data: [{ id: 'product-1', active: true }] });
        }
        if (url.endsWith('/products/product-1')) {
          return jsonResponse({
            skus: [{ code: 'SKU-1', active: true }],
          });
        }
        if (url.endsWith('/inventory/SKU-1')) {
          return jsonResponse({
            balances: [
              { location: { id: 'STORE-01', type: 'STORE' } },
              { location: { id: 'DC-01', type: 'DC' } },
              { location: { id: 'CUSTOMER-1', type: 'CUSTOMER' } },
            ],
          });
        }
        if (url.endsWith('/inventory/movements')) {
          return jsonResponse({ id: 'movement-1' }, 201);
        }
        throw new Error(`Ruta inesperada: ${url}`);
      }),
    );

    const service = new InventorySeedService(
      createConfig({
        INVENTORY_SEED_API_URL: 'http://localhost:8080/api',
        INVENTORY_SEED_CONFIRM: 'YES',
        INVENTORY_SEED_ALL_LOCATIONS: 'YES',
        INVENTORY_SEED_RUN_ID: 'prueba-v2',
        INVENTORY_SEED_QUANTITY: '100',
        AUTH_SEED_PASSWORD: 'solo-prueba',
      }),
    );

    await service.run();

    const movements = calls.filter((call) =>
      call.url.endsWith('/inventory/movements'),
    );
    expect(movements).toHaveLength(2);
    expect(
      movements.map(
        (call) =>
          JSON.parse(String(call.init?.body)) as Record<string, unknown>,
      ),
    ).toEqual([
      expect.objectContaining({ locationId: 'STORE-01', quantity: 100 }),
      expect.objectContaining({ locationId: 'DC-01', quantity: 100 }),
    ]);
    expect(movements.map((call) => call.init?.headers)).toEqual([
      expect.objectContaining({
        'Idempotency-Key': 'inventory-seed:prueba-v2:STORE-01:SKU-1',
      }),
      expect.objectContaining({
        'Idempotency-Key': 'inventory-seed:prueba-v2:DC-01:SKU-1',
      }),
    ]);
  });

  it('mantiene DC-01 como destino predeterminado cuando no se habilitan todas las ubicaciones', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.endsWith('/auth/login')) {
          return jsonResponse({ accessToken: 'token-demo' });
        }
        if (url.includes('/products?page=1')) {
          return jsonResponse({ data: [{ id: 'product-1', active: true }] });
        }
        if (url.endsWith('/products/product-1')) {
          return jsonResponse({ skus: [{ code: 'SKU-1', active: true }] });
        }
        if (url.endsWith('/inventory/movements')) {
          return jsonResponse({ id: 'movement-1' }, 201);
        }
        throw new Error(`Ruta inesperada: ${url}`);
      }),
    );

    const service = new InventorySeedService(
      createConfig({
        INVENTORY_SEED_API_URL: 'http://localhost:8080/api',
        INVENTORY_SEED_CONFIRM: 'YES',
        INVENTORY_SEED_RUN_ID: 'predeterminado',
        AUTH_SEED_PASSWORD: 'solo-prueba',
      }),
    );

    await service.run();

    expect(calls.some((call) => call.url.includes('/inventory/SKU-1'))).toBe(
      false,
    );
    const movement = calls.find((call) =>
      call.url.endsWith('/inventory/movements'),
    );
    expect(JSON.parse(String(movement?.init?.body))).toEqual(
      expect.objectContaining({ locationId: 'DC-01', quantity: 10 }),
    );
  });

  it('rechaza la ruta /api al apuntar directamente a Cloud Run staging', async () => {
    const service = new InventorySeedService(
      createConfig({
        INVENTORY_SEED_API_URL:
          'https://sgo-api-staging-demo.us-central1.run.app/api',
        INVENTORY_SEED_REMOTE_CONFIRM:
          'https://sgo-api-staging-demo.us-central1.run.app',
        INVENTORY_SEED_CONFIRM: 'YES',
        AUTH_SEED_PASSWORD: 'solo-prueba',
      }),
    );

    await expect(service.run()).rejects.toThrow(
      'debe ser el origen Cloud Run sin rutas como /api',
    );
  });
});
