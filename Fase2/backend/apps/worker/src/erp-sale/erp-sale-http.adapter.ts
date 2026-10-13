import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import type {
  ErpPaymentRegistrationRequest,
  ErpSaleRegistrationRequest,
  ErpSaleRegistrationResponse,
} from '@sgo/contracts';

export type ErpSaleDeliveryOutcome =
  | { kind: 'ACKED'; duplicate: boolean }
  | { kind: 'TIMEOUT' }
  | { kind: 'UNAVAILABLE' }
  | { kind: 'REJECTED' }
  | { kind: 'INVALID_RESPONSE' };

@Injectable()
export class ErpSaleHttpAdapter {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    this.baseUrl = config
      .get<string>('ERP_BASE_URL', 'http://erp:3000')
      .replace(/\/$/, '');
    this.timeoutMs = config.get<number>('ERP_SALE_TIMEOUT_MS', 5_000);
  }

  async registerSale(
    customerId: string,
    request: ErpSaleRegistrationRequest,
    cancellationSignal: AbortSignal,
  ): Promise<ErpSaleDeliveryOutcome> {
    return this.send('record-sale', 'erp-sale', customerId, request, cancellationSignal);
  }

  async registerPayment(
    customerId: string,
    request: ErpPaymentRegistrationRequest,
    cancellationSignal: AbortSignal,
  ): Promise<ErpSaleDeliveryOutcome> {
    return this.send('record-payment', 'erp-payment', customerId, request, cancellationSignal);
  }

  private async send(
    path: 'record-sale' | 'record-payment',
    keyPrefix: 'erp-sale' | 'erp-payment',
    customerId: string,
    request: ErpSaleRegistrationRequest | ErpPaymentRegistrationRequest,
    cancellationSignal: AbortSignal,
  ): Promise<ErpSaleDeliveryOutcome> {
    const timeoutController = new AbortController();
    const timeout = setTimeout(() => timeoutController.abort(), this.timeoutMs);
    const signal = AbortSignal.any([
      cancellationSignal,
      timeoutController.signal,
    ]);

    try {
      const response = await fetchSimulator(
        `${this.baseUrl}/customers/${encodeURIComponent(customerId)}/${path}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': `${keyPrefix}:${request.orderId}:${customerId}`,
          },
          body: JSON.stringify(request),
          signal,
        },
      );

      // La venta puede seguir en otro job del outbox; reintentar el pago.
      if ((path === 'record-payment' && response.status === 404) || response.status >= 500) {
        return { kind: 'UNAVAILABLE' };
      }
      if (!response.ok) return { kind: 'REJECTED' };
      const body = (await response.json().catch(() => null)) as ErpSaleRegistrationResponse | null;
      if (
        !body ||
        body.customerId !== customerId ||
        body.orderId !== request.orderId ||
        typeof body.duplicate !== 'boolean'
      ) {
        return { kind: 'INVALID_RESPONSE' };
      }
      return { kind: 'ACKED', duplicate: body.duplicate };
    } catch (error) {
      if (timeoutController.signal.aborted) return { kind: 'TIMEOUT' };
      if (cancellationSignal.aborted) throw error;
      return { kind: 'UNAVAILABLE' };
    } finally {
      clearTimeout(timeout);
    }
  }
}
