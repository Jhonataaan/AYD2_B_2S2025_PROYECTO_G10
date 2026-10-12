import { ConflictException, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import {
  CREDIT_REPAYMENT_PERIOD_DAYS,
  type CreateCreditApplicationCommandV1,
  type CreditApplicationPort,
  type CreditApplicationResultV1,
} from '@sgo/contracts';
import {
  CreditStore,
  type CreditApplicationRecord,
} from '../infrastructure/credit.store.js';

/**
 * Casos de uso de la solicitud de crédito: crear de forma idempotente y
 * consultar solo el recurso propio. La decisión no ocurre aquí: la solicitud
 * nace pendiente y la evalúa el worker, así la petición nunca espera al ERP.
 */
@Injectable()
export class CreditApplicationService implements CreditApplicationPort {
  constructor(private readonly store: CreditStore) {}

  async createApplication(
    command: CreateCreditApplicationCommandV1,
  ): Promise<CreditApplicationResultV1> {
    const idempotencyKey = command.context.idempotencyKey.trim();
    const fingerprint = fingerprintApplication(command);

    const existing = await this.store.findExisting(
      idempotencyKey,
      command.orderId,
    );
    if (existing) return this.replay(existing, fingerprint);

    const result = await this.store.createWithEvaluationJob({
      applicationId: randomUUID(),
      orderId: command.orderId,
      customerId: command.customerId,
      amountMinor: command.amount.amountMinor,
      currency: command.amount.currency,
      idempotencyKey,
      requestFingerprint: fingerprint,
      correlationId: command.context.correlationId,
    });
    if (result.application) return toResult(result.application);

    // Solicitud concurrente con la misma llave u orden: gana la primera y
    // esta devuelve su recurso en lugar de crear otro.
    const winner = await this.store.findExisting(idempotencyKey, command.orderId);
    if (!winner) {
      throw new ConflictException(
        'No fue posible registrar la solicitud de crédito; intenta de nuevo.',
      );
    }
    return this.replay(winner, fingerprint);
  }

  async getApplicationByOrderId(
    orderId: string,
    customerId: string,
  ): Promise<CreditApplicationResultV1 | null> {
    const application = await this.store.findByOrderId(orderId);
    return this.ownedBy(application, customerId);
  }

  async getApplicationById(
    applicationId: string,
    customerId: string,
  ): Promise<CreditApplicationResultV1 | null> {
    const application = await this.store.findById(applicationId);
    return this.ownedBy(application, customerId);
  }

  /** Un recurso ajeno responde igual que uno inexistente: no filtra su existencia. */
  private ownedBy(
    application: CreditApplicationRecord | null,
    customerId: string,
  ): CreditApplicationResultV1 | null {
    if (!application || application.customerId !== customerId) return null;
    return toResult(application);
  }

  private replay(
    existing: CreditApplicationRecord,
    fingerprint: string,
  ): CreditApplicationResultV1 {
    if (existing.requestFingerprint !== fingerprint) {
      throw new ConflictException(
        'La llave de idempotencia o la orden ya se usó con otra solicitud de crédito.',
      );
    }
    return toResult(existing);
  }
}

export function fingerprintApplication(
  command: Pick<
    CreateCreditApplicationCommandV1,
    'orderId' | 'customerId' | 'amount'
  >,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        command.orderId,
        command.customerId,
        command.amount.amountMinor,
        command.amount.currency,
      ]),
    )
    .digest('hex');
}

export function toResult(
  application: CreditApplicationRecord,
): CreditApplicationResultV1 {
  return {
    applicationId: application.id,
    orderId: application.orderId,
    status: application.status,
    requestedAmount: {
      amountMinor: application.amountMinor,
      currency: application.currency,
    },
    repaymentPeriodDays: CREDIT_REPAYMENT_PERIOD_DAYS,
    ...(application.policyVersion
      ? { policyVersion: application.policyVersion }
      : {}),
    publicReasonCodes: application.publicReasonCodes,
    createdAt: application.createdAt.toISOString(),
    ...(application.decidedAt
      ? { decidedAt: application.decidedAt.toISOString() }
      : {}),
    ...(application.dueAt ? { dueAt: application.dueAt.toISOString() } : {}),
  };
}
