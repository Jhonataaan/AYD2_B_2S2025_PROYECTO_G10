import {
  BadGatewayException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
  LogisticsProviderPort,
  OperationContext,
  ShipmentRequest,
  ShipmentResult,
} from '@sgo/contracts';

const DEFAULT_TIMEOUT_MS = 5000;

interface LogiExpressResponse {
  id: string;
  trackingId: string;
  orderId: string;
  status: string;
  message?: string;
  reason?: string;
}

@Injectable()
export class LogiExpressHttpAdapter implements LogisticsProviderPort {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly webhookSecret: string;

  constructor(configService: ConfigService) {
    this.baseUrl =
      configService.get<string>('LOGIEXPRESS_BASE_URL') ??
      'http://logiexpress:3000';
    this.timeoutMs =
      Number(configService.get<string>('LOGIEXPRESS_TIMEOUT_MS')) ||
      DEFAULT_TIMEOUT_MS;
    this.webhookSecret =
      configService.get<string>('LOGIEXPRESS_WEBHOOK_SECRET') ??
      'dev_logiexpress_webhook_secret';
  }

  async createShipment(
    request: ShipmentRequest,
    context: OperationContext,
  ): Promise<ShipmentResult> {
    const idempotencyKey = context.idempotencyKey || request.orderId;
    const body = {
      orderId: request.orderId,
      originLocationId: request.originLocationId,
      recipientName: request.recipientName,
      address: request.address,
      phone: request.phone,
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetchSimulator(`${this.baseUrl}/shipments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
          'X-Correlation-ID': context.correlationId || '',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const data = (await response.json().catch(() => ({}))) as LogiExpressResponse;

      if (response.status === 201 || response.status === 200) {
        return {
          externalShipmentId: data.id,
          trackingCode: data.trackingId,
          status: 'CREATED',
        };
      }

      if (response.status === 422) {
        return {
          externalShipmentId: '',
          trackingCode: '',
          status: 'REJECTED',
          reason: data.message || 'Dirección fuera de cobertura',
        };
      }

      if (response.status === 500) {
        throw new BadGatewayException(
          data.message || 'LogiExpress respondió con un error 500.',
        );
      }

      throw new BadGatewayException(
        data.message || `LogiExpress respondió con HTTP ${response.status}.`,
      );
    } catch (err: unknown) {
      if (err instanceof BadGatewayException || err instanceof UnprocessableEntityException) {
        throw err;
      }
      const isAbort = (err as Error)?.name === 'AbortError';
      if (isAbort) {
        throw new BadGatewayException(
          `Timeout al comunicarse con LogiExpress tras ${this.timeoutMs}ms.`,
        );
      }
      throw new BadGatewayException(
        `Error de red o comunicación con LogiExpress: ${(err as Error)?.message || 'Desconocido'}`,
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  async getShipment(
    idOrTracking: string,
    context: OperationContext,
  ): Promise<ShipmentResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetchSimulator(
        `${this.baseUrl}/shipments/${encodeURIComponent(idOrTracking)}`,
        {
          headers: {
            'X-Correlation-ID': context.correlationId || '',
          },
          signal: controller.signal,
        },
      );

      const data = (await response.json().catch(() => ({}))) as LogiExpressResponse;

      if (response.status === 404) {
        throw new NotFoundException(
          `Envío "${idOrTracking}" no encontrado en LogiExpress.`,
        );
      }

      if (!response.ok) {
        throw new BadGatewayException(
          data.message || `Error al consultar LogiExpress: HTTP ${response.status}`,
        );
      }

      return {
        externalShipmentId: data.id,
        trackingCode: data.trackingId,
        status: data.status === 'REJECTED' ? 'REJECTED' : 'CREATED',
        reason: data.reason,
      };
    } catch (err: unknown) {
      if (err instanceof NotFoundException || err instanceof BadGatewayException) {
        throw err;
      }
      throw new BadGatewayException(
        `Error de comunicación con LogiExpress: ${(err as Error)?.message || 'Desconocido'}`,
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  async getShipmentStatus(
    externalShipmentId: string,
    context: OperationContext,
  ): Promise<string> {
    const shipment = await this.getShipment(externalShipmentId, context);
    return shipment.status;
  }

  validateWebhook(
    rawBody: string | Buffer | Record<string, unknown>,
    signature: string,
    _timestamp?: string,
  ): boolean {
    if (!signature) {
      return false;
    }

    // 1. Intentar validar usando la estructura canónica emitida por LogiExpress
    let parsed: any = null;
    if (typeof rawBody === 'object' && rawBody !== null && !Buffer.isBuffer(rawBody)) {
      parsed = rawBody;
    } else {
      try {
        parsed = JSON.parse(
          typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8'),
        );
      } catch {
        parsed = null;
      }
    }

    if (parsed && typeof parsed === 'object') {
      const canonicalPayload: Record<string, unknown> = {
        eventId: parsed.eventId,
        eventType: parsed.eventType || 'shipment.status_updated',
        shipmentId: parsed.shipmentId,
        trackingId: parsed.trackingId,
        orderId: parsed.orderId,
        status: parsed.status,
        timestamp: parsed.timestamp,
      };
      if (parsed.reason !== undefined && parsed.reason !== null) {
        canonicalPayload.reason = parsed.reason;
      }

      const canonicalStr = JSON.stringify(canonicalPayload);
      const expectedCanonical = createHmac('sha256', this.webhookSecret)
        .update(canonicalStr)
        .digest('hex');

      if (
        expectedCanonical.length === signature.length &&
        timingSafeEqual(
          Buffer.from(expectedCanonical, 'utf8'),
          Buffer.from(signature, 'utf8'),
        )
      ) {
        return true;
      }
    }

    // 2. Validación de respaldo contra el string crudo
    const payloadStr =
      typeof rawBody === 'string'
        ? rawBody
        : Buffer.isBuffer(rawBody)
        ? rawBody.toString('utf8')
        : JSON.stringify(rawBody);

    const expectedSignature = createHmac('sha256', this.webhookSecret)
      .update(payloadStr)
      .digest('hex');

    if (expectedSignature.length !== signature.length) {
      return false;
    }

    try {
      return timingSafeEqual(
        Buffer.from(expectedSignature, 'utf8'),
        Buffer.from(signature, 'utf8'),
      );
    } catch {
      return false;
    }
  }
}
