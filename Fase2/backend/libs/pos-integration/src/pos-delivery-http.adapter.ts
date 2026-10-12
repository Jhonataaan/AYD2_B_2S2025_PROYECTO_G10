import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';

const DEFAULT_TIMEOUT_MS = 5000;

export interface PosDeliveryRequest {
  storeId: string;
  eventId: string;
  type: string;
  payload: Record<string, unknown>;
}

export type PosDeliveryOutcome =
  | { kind: 'ACKED'; ack: true; duplicate: boolean; receivedAt: string }
  | { kind: 'PROVIDER_TIMEOUT'; reason: string }
  | { kind: 'PROVIDER_UNAVAILABLE'; reason: string }
  | { kind: 'INVALID_REQUEST'; reason: string };

/**
 * Adaptador de ENTREGA de eventos hacia `POST /stores/:storeId/events` del
 * POS Simulator (SGO2-10). Distinto de `PosSimulatorProxyService` (panel
 * admin, solo escenarios/salud): este nunca lanza, siempre devuelve un
 * resultado tipado — el `OutboxJobHandler` decide si reintentar, igual que
 * `SatHttpAdapter.certify()` para facturación.
 */
@Injectable()
export class PosDeliveryHttpAdapter {
  private readonly logger = new Logger(PosDeliveryHttpAdapter.name);
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(configService: ConfigService) {
    this.baseUrl =
      configService.get<string>('POS_BASE_URL') ?? 'http://pos:3000';
    // Timeout del ADAPTADOR DE ENTREGA (worker, en background), distinto de
    // POS_SIMULATOR_REQUEST_TIMEOUT_MS (proxy admin de la API, interactivo).
    this.timeoutMs =
      Number(configService.get<string>('POS_EVENT_DELIVERY_TIMEOUT_MS')) ||
      DEFAULT_TIMEOUT_MS;
  }

  async deliverEvent(request: PosDeliveryRequest): Promise<PosDeliveryOutcome> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetchSimulator(
        `${this.baseUrl}/stores/${encodeURIComponent(request.storeId)}/events`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: request.eventId,
            type: request.type,
            payload: request.payload,
          }),
          signal: controller.signal,
        },
      );

      const body = (await response.json().catch(() => ({}))) as {
        ack?: boolean;
        duplicate?: boolean;
        receivedAt?: string;
        message?: string;
      };

      if (response.ok) {
        return {
          kind: 'ACKED',
          ack: true,
          duplicate: Boolean(body.duplicate),
          receivedAt: body.receivedAt ?? new Date().toISOString(),
        };
      }

      if (response.status === 503 || response.status === 502) {
        return {
          kind: 'PROVIDER_UNAVAILABLE',
          reason: body.message ?? `Tienda ${request.storeId} no disponible.`,
        };
      }
      if (response.status === 408) {
        return {
          kind: 'PROVIDER_TIMEOUT',
          reason:
            body.message ?? `Tiempo de espera agotado en ${request.storeId}.`,
        };
      }
      if (response.status >= 500) {
        return {
          kind: 'PROVIDER_UNAVAILABLE',
          reason: body.message ?? `POS respondió ${response.status}.`,
        };
      }

      // 4xx: casi siempre indica un eventId/storeId inválido de nuestro lado.
      return {
        kind: 'INVALID_REQUEST',
        reason: body.message ?? `POS rechazó la solicitud (${response.status}).`,
      };
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        this.logger.warn(
          `Timeout entregando evento a ${request.storeId} en ${this.baseUrl}`,
        );
        return {
          kind: 'PROVIDER_TIMEOUT',
          reason: 'Tiempo de espera agotado esperando al POS Simulator.',
        };
      }
      const message = error instanceof Error ? error.message : 'unknown error';
      this.logger.error(`Error conectando al POS Simulator: ${message}`);
      return { kind: 'PROVIDER_UNAVAILABLE', reason: message };
    } finally {
      clearTimeout(timer);
    }
  }
}
