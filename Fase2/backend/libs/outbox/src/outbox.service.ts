import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

export interface EnqueueOutboxEvent {
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  correlationId?: string;
}

interface InsertedOutboxEvent {
  id: string;
}

@Injectable()
export class OutboxService {
  async enqueue(
    transactionManager: EntityManager,
    event: EnqueueOutboxEvent,
  ): Promise<string> {
    if (!transactionManager.queryRunner?.isTransactionActive) {
      throw new Error(
        'Outbox events must be enqueued with an active business transaction.',
      );
    }

    const rows = (await transactionManager.query(
      `
        INSERT INTO "integration"."outbox_events" (
          "event_type",
          "aggregate_type",
          "aggregate_id",
          "payload",
          "correlation_id"
        )
        VALUES ($1, $2, $3, $4::jsonb, $5)
        RETURNING "id";
      `,
      [
        event.eventType,
        event.aggregateType,
        event.aggregateId,
        JSON.stringify(event.payload),
        event.correlationId ?? null,
      ],
    )) as InsertedOutboxEvent[];

    const inserted = rows[0];
    if (!inserted?.id) {
      throw new Error('Outbox insert did not return an event ID.');
    }

    return inserted.id;
  }
}
