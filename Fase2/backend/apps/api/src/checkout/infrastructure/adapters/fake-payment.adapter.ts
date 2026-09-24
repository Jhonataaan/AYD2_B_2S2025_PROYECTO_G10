import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type {
  Money,
  OperationContext,
  PaymentPort,
  PaymentRequest,
  PaymentResult,
} from '@sgo/contracts';

@Injectable()
export class FakePaymentAdapter implements PaymentPort {
  private shouldDecline = false;

  setShouldDecline(decline: boolean): void {
    this.shouldDecline = decline;
  }

  async authorize(
    _request: PaymentRequest,
    _context: OperationContext,
  ): Promise<PaymentResult> {
    if (this.shouldDecline) {
      return {
        externalTransactionId: `TX-DECLINED-${randomUUID()}`,
        status: 'DECLINED',
        reason: 'Fondos insuficientes o tarjeta rechazada por el banco emisor.',
      };
    }

    return {
      externalTransactionId: `TX-AUTH-${randomUUID()}`,
      status: 'APPROVED',
    };
  }

  async refund(
    externalTransactionId: string,
    _amount: Money,
    _context: OperationContext,
  ): Promise<PaymentResult> {
    return {
      externalTransactionId: `REFUND-${externalTransactionId}`,
      status: 'APPROVED',
    };
  }
}
