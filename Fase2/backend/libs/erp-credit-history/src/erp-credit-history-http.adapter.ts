import { Injectable, Logger } from '@nestjs/common';
import { fetchSimulator } from '@sgo/platform';
import type { OperationContext } from '../../contracts/src/common/operation-context.js';
import {
  ERP_CREDIT_HISTORY_PORT,
  type ErpCreditHistoryPort,
  type ErpCustomerCreditHistoryResponse,
} from '../../contracts/src/erp/erp-credit-history.port.js';

@Injectable()
export class ErpCreditHistoryHttpAdapter implements ErpCreditHistoryPort {
  private readonly logger = new Logger(ErpCreditHistoryHttpAdapter.name);
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor() {
    this.baseUrl = process.env.ERP_BASE_URL || 'http://erp:3000';
    this.timeoutMs = Number(process.env.ERP_REQUEST_TIMEOUT_MS) || 3000;
  }

  async fetchCreditHistory(
    customerId: string,
    context: OperationContext,
  ): Promise<ErpCustomerCreditHistoryResponse | null> {
    const url = `${this.baseUrl}/customers/${encodeURIComponent(customerId)}/credit-history`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      this.logger.debug(
        `Consultando historial ERP para cliente: ${customerId} (correlation: ${context.correlationId})`,
      );

      const response = await fetchSimulator(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-correlation-id': context.correlationId,
        },
        signal: controller.signal,
      });

      if (response.status === 404) {
        return null;
      }

      if (!response.ok) {
        throw new Error(
          `ERP respondió con status ${response.status}: ${response.statusText}`,
        );
      }

      const data = (await response.json()) as ErpCustomerCreditHistoryResponse;
      return data;
    } catch (error: any) {
      if (error.name === 'AbortError') {
        this.logger.error(
          `Timeout de ${this.timeoutMs}ms excedido consultando ERP para ${customerId}`,
        );
        throw new Error('ERP_TIMEOUT');
      }

      this.logger.error(
        `Error al comunicar con ERP-Core: ${error.message}`,
        error.stack,
      );
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
