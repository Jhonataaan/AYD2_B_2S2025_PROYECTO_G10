import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { ErpSaleHttpAdapter } from './erp-sale-http.adapter.js';

const request = {
  orderId: 'order-1',
  amountMinor: 25000,
  currency: 'GTQ',
  occurredAt: '2026-10-11T12:00:00.000Z',
};

function createAdapter(): ErpSaleHttpAdapter {
  return new ErpSaleHttpAdapter({
    get: vi.fn((key: string, fallback: unknown) => {
      if (key === 'ERP_BASE_URL') return 'http://erp:3000/';
      if (key === 'ERP_SALE_TIMEOUT_MS') return 5_000;
      return fallback;
    }),
  } as unknown as ConfigService);
}

describe('ErpSaleHttpAdapter', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('envía una clave idempotente estable y valida el ACK', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          customerId: 'customer-1',
          orderId: 'order-1',
          duplicate: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      createAdapter().registerSale(
        'customer-1',
        request,
        new AbortController().signal,
      ),
    ).resolves.toEqual({ kind: 'ACKED', duplicate: false });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://erp:3000/customers/customer-1/record-sale',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Idempotency-Key': 'erp-sale:order-1:customer-1',
        }),
      }),
    );
  });

  it('clasifica un HTTP 500 como indisponibilidad reintentable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 500 })),
    );

    await expect(
      createAdapter().registerSale(
        'customer-1',
        request,
        new AbortController().signal,
      ),
    ).resolves.toEqual({ kind: 'UNAVAILABLE' });
  });

  it('rechaza un ACK cuyo pedido no coincide', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            customerId: 'customer-1',
            orderId: 'another-order',
            duplicate: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    await expect(
      createAdapter().registerSale(
        'customer-1',
        request,
        new AbortController().signal,
      ),
    ).resolves.toEqual({ kind: 'INVALID_RESPONSE' });
  });

  it('entrega un pago con clave estable y reintenta si la venta aún no llegó', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(
        JSON.stringify({ customerId: 'customer-1', orderId: 'order-1', duplicate: false }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ));
    vi.stubGlobal('fetch', fetchMock);
    const adapter = createAdapter();
    const payment = { orderId: 'order-1', paidAt: '2026-10-11T12:05:00.000Z' };
    const signal = new AbortController().signal;

    await expect(adapter.registerPayment('customer-1', payment, signal))
      .resolves.toEqual({ kind: 'UNAVAILABLE' });
    await expect(adapter.registerPayment('customer-1', payment, signal))
      .resolves.toEqual({ kind: 'ACKED', duplicate: false });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://erp:3000/customers/customer-1/record-payment',
      expect.objectContaining({
        headers: expect.objectContaining({
          'Idempotency-Key': 'erp-payment:order-1:customer-1',
        }),
      }),
    );
  });
});
