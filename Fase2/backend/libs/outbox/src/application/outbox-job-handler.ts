export interface OutboxJobMessage {
  readonly id: string;
  readonly jobType: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly payloadVersion: number;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly deduplicationKey: string;
  readonly correlationId: string | null;
  readonly attemptCount: number;
  readonly attemptsInCycle: number;
}

export interface OutboxJobHandler {
  readonly jobType: string;
  handle(
    job: OutboxJobMessage,
    context: OutboxJobHandlerContext,
  ): Promise<void>;
}

export interface OutboxJobHandlerContext {
  readonly signal: AbortSignal;
}
