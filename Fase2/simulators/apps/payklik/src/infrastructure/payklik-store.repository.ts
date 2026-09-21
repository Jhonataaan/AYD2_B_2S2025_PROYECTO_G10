import { Injectable } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import type {
  PayklikPaymentRecord,
  PayklikPaymentStatus,
  PayklikRefundRecord,
  PayklikRefundResult,
  CreatePaymentInput,
} from '../domain/payklik-payment.js';
import {
  defaultPayklikScenario,
  type PayklikScenarioState,
} from '../domain/payklik-scenario.js';

export interface StoredPayklikPayment {
  record: PayklikPaymentRecord;
  fingerprint: string;
}

interface StoredPayklikRefund {
  paymentId: string;
  refund: PayklikRefundRecord;
}

/** El estado simulado vive en memoria y se limpia al reiniciar o ejecutar reset. */
@Injectable()
export class PayklikStoreRepository {
  private scenario: PayklikScenarioState = defaultPayklikScenario();
  private readonly payments = new Map<string, StoredPayklikPayment>();
  private readonly paymentIdByKey = new Map<string, string>();
  private readonly refundsByKey = new Map<string, StoredPayklikRefund>();

  getScenario(): PayklikScenarioState {
    return { ...this.scenario };
  }

  setScenario(state: PayklikScenarioState): void {
    this.scenario = { ...state };
  }

  /** Cuenta cada solicitud de cobro o reembolso, incluidas las que fallan. */
  registerRequest(): number {
    this.scenario = {
      ...this.scenario,
      requestCount: this.scenario.requestCount + 1,
    };
    return this.scenario.requestCount;
  }

  consumePlannedFailure(): boolean {
    if (
      this.scenario.scenario !== 'FAIL_FIRST_N' ||
      this.scenario.remainingFailures === 0
    ) {
      return false;
    }

    this.scenario = {
      ...this.scenario,
      remainingFailures: this.scenario.remainingFailures - 1,
      updatedAt: new Date().toISOString(),
    };
    return true;
  }

  findPaymentById(paymentId: string): StoredPayklikPayment | undefined {
    const stored = this.payments.get(paymentId);
    return stored ? this.copyStored(stored) : undefined;
  }

  findPaymentByKey(idempotencyKey: string): StoredPayklikPayment | undefined {
    const paymentId = this.paymentIdByKey.get(idempotencyKey);
    return paymentId ? this.findPaymentById(paymentId) : undefined;
  }

  createPayment(input: {
    payment: CreatePaymentInput;
    idempotencyKey: string;
    fingerprint: string;
    status: Extract<PayklikPaymentStatus, 'APPROVED' | 'REJECTED'>;
    failureCode: string | null;
  }): PayklikPaymentRecord {
    const now = new Date().toISOString();
    const approved = input.status === 'APPROVED';
    const record: PayklikPaymentRecord = {
      paymentId: randomUUID(),
      reference: `PK-${randomBytes(6).toString('hex').toUpperCase()}`,
      authorizationCode: approved
        ? randomBytes(3).toString('hex').toUpperCase()
        : null,
      idempotencyKey: input.idempotencyKey,
      orderId: input.payment.orderId,
      amountMinor: input.payment.amountMinor,
      currency: input.payment.currency,
      method: input.payment.method,
      status: input.status,
      failureCode: input.failureCode,
      refundedAmountMinor: 0,
      refunds: [],
      createdAt: now,
      updatedAt: now,
    };

    this.payments.set(record.paymentId, {
      record,
      fingerprint: input.fingerprint,
    });
    this.paymentIdByKey.set(input.idempotencyKey, record.paymentId);
    return this.copyRecord(record);
  }

  findRefundByKey(
    idempotencyKey: string,
  ): { paymentId: string; refund: PayklikRefundRecord } | undefined {
    const stored = this.refundsByKey.get(idempotencyKey);
    return stored
      ? { paymentId: stored.paymentId, refund: { ...stored.refund } }
      : undefined;
  }

  /** Registra el reembolso y actualiza el saldo del pago original. */
  createRefund(input: {
    paymentId: string;
    idempotencyKey: string;
    amountMinor: number;
    currency: string;
  }): PayklikRefundResult {
    const stored = this.payments.get(input.paymentId);
    if (!stored) throw new Error('El pago a reembolsar no existe.');

    const now = new Date().toISOString();
    const refund: PayklikRefundRecord = {
      refundId: randomUUID(),
      reference: `PKR-${randomBytes(6).toString('hex').toUpperCase()}`,
      idempotencyKey: input.idempotencyKey,
      amountMinor: input.amountMinor,
      currency: input.currency,
      createdAt: now,
    };
    const refundedAmountMinor =
      stored.record.refundedAmountMinor + input.amountMinor;

    stored.record = {
      ...stored.record,
      refundedAmountMinor,
      status:
        refundedAmountMinor === stored.record.amountMinor
          ? 'REFUNDED'
          : stored.record.status,
      refunds: [...stored.record.refunds, refund],
      updatedAt: now,
    };
    this.refundsByKey.set(input.idempotencyKey, {
      paymentId: input.paymentId,
      refund,
    });

    return this.buildRefundResult(stored.record, refund);
  }

  buildRefundResult(
    record: PayklikPaymentRecord,
    refund: PayklikRefundRecord,
  ): PayklikRefundResult {
    return {
      refund: { ...refund },
      paymentId: record.paymentId,
      paymentStatus: record.status,
      refundedAmountMinor: record.refundedAmountMinor,
      remainingAmountMinor: record.amountMinor - record.refundedAmountMinor,
    };
  }

  listPayments(input: {
    status?: PayklikPaymentStatus;
    page: number;
    limit: number;
  }): { data: PayklikPaymentRecord[]; total: number } {
    const allPayments = [...this.payments.values()]
      .map(({ record }) => record)
      .filter((record) => !input.status || record.status === input.status)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    const start = (input.page - 1) * input.limit;

    return {
      data: allPayments
        .slice(start, start + input.limit)
        .map((record) => this.copyRecord(record)),
      total: allPayments.length,
    };
  }

  reset(): void {
    this.scenario = defaultPayklikScenario();
    this.payments.clear();
    this.paymentIdByKey.clear();
    this.refundsByKey.clear();
  }

  private copyStored(stored: StoredPayklikPayment): StoredPayklikPayment {
    return {
      record: this.copyRecord(stored.record),
      fingerprint: stored.fingerprint,
    };
  }

  private copyRecord(record: PayklikPaymentRecord): PayklikPaymentRecord {
    return {
      ...record,
      refunds: record.refunds.map((refund) => ({ ...refund })),
    };
  }
}
