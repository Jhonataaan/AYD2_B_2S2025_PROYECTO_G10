import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  CREDIT_REPAYMENT_PERIOD_DAYS,
  type CreateCreditApplicationCommandV1,
  type CreditApplicationPort,
  type CreditApplicationResultV1,
  type CreditApplicationStatus,
} from '@sgo/contracts';

@Injectable()
export class FakeCreditApplicationAdapter implements CreditApplicationPort {
  private readonly applicationsByOrder = new Map<
    string,
    CreditApplicationResultV1 & { customerId: string; idempotencyKey: string }
  >();
  private readonly applicationsById = new Map<
    string,
    CreditApplicationResultV1 & { customerId: string; idempotencyKey: string }
  >();
  private readonly applicationsByIdempotency = new Map<
    string,
    CreditApplicationResultV1 & { customerId: string; idempotencyKey: string }
  >();

  async createApplication(
    command: CreateCreditApplicationCommandV1,
  ): Promise<CreditApplicationResultV1> {
    const idemKey = command.context.idempotencyKey;
    if (idemKey && this.applicationsByIdempotency.has(idemKey)) {
      return this.applicationsByIdempotency.get(idemKey)!;
    }

    if (this.applicationsByOrder.has(command.orderId)) {
      return this.applicationsByOrder.get(command.orderId)!;
    }

    const now = new Date();
    const dueAt = new Date(
      now.getTime() + CREDIT_REPAYMENT_PERIOD_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();

    const application: CreditApplicationResultV1 & {
      customerId: string;
      idempotencyKey: string;
    } = {
      applicationId: randomUUID(),
      orderId: command.orderId,
      customerId: command.customerId,
      idempotencyKey: idemKey,
      status: 'PENDING_EVALUATION',
      requestedAmount: command.amount,
      repaymentPeriodDays: CREDIT_REPAYMENT_PERIOD_DAYS,
      policyVersion: 'v1.0.0-policy',
      publicReasonCodes: [],
      createdAt: now.toISOString(),
      dueAt,
    };

    this.applicationsByOrder.set(command.orderId, application);
    this.applicationsById.set(application.applicationId, application);
    if (idemKey) {
      this.applicationsByIdempotency.set(idemKey, application);
    }

    return application;
  }

  async getApplicationByOrderId(
    orderId: string,
    customerId: string,
  ): Promise<CreditApplicationResultV1 | null> {
    const app = this.applicationsByOrder.get(orderId);
    if (!app || app.customerId !== customerId) {
      return null;
    }
    return app;
  }

  async getApplicationById(
    applicationId: string,
    customerId: string,
  ): Promise<CreditApplicationResultV1 | null> {
    const app = this.applicationsById.get(applicationId);
    if (!app || app.customerId !== customerId) {
      return null;
    }
    return app;
  }

  /**
   * Método de utilidad para pruebas asíncronas o simulación de decisión.
   */
  simulateDecision(
    orderId: string,
    status: CreditApplicationStatus,
    reasonCodes: readonly any[] = [],
  ): CreditApplicationResultV1 | null {
    const app = this.applicationsByOrder.get(orderId);
    if (!app) return null;

    app.status = status;
    app.decidedAt = new Date().toISOString();
    app.publicReasonCodes = reasonCodes;
    return app;
  }
}
