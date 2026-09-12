export interface OperationContext {
  correlationId: string;
  idempotencyKey?: string;
  actorId?: string;
}

export interface Money {
  amountMinor: number;
  currency: string;
}
