import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type {
  NotificationChannelName,
  NotificationDeliveryStatus,
} from '@sgo/contracts';
import { OutboxJobError } from '@sgo/outbox';
import { DataSource, Repository } from 'typeorm';
import { DEFAULT_NOTIFICATION_PREFERENCES } from './notification-preferences.defaults.js';
import { NotificationPreferenceEntity } from './infrastructure/persistence/notification-preference.entity.js';

export interface NotificationChannelPreferences {
  emailEnabled: boolean;
  smsEnabled: boolean;
  pushEnabled: boolean;
}

export interface NotificationHistoryAttempt {
  userId: string;
  orderId: string;
  outboxJobId: string;
  deduplicationKey: string;
  eventType: string;
  channel: NotificationChannelName;
  payloadVersion: number;
  correlationId: string | null;
}

interface HistoryStatusRow {
  status: NotificationDeliveryStatus;
}

interface InsertedRow {
  id: string;
}

@Injectable()
export class NotificationDeliveryStore {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(NotificationPreferenceEntity)
    private readonly preferences: Repository<NotificationPreferenceEntity>,
  ) {}

  async findPreferences(
    userId: string,
  ): Promise<NotificationChannelPreferences> {
    const records = await this.preferences.find({ where: { userId } });
    const enabled = { ...DEFAULT_NOTIFICATION_PREFERENCES };

    for (const preference of records) {
      enabled[preference.channel] = preference.enabled;
    }

    return {
      emailEnabled: enabled.EMAIL,
      smsEnabled: enabled.SMS,
      pushEnabled: enabled.PUSH,
    };
  }

  async beginAttempt(attempt: NotificationHistoryAttempt): Promise<boolean> {
    // El UPSERT conserva un solo historial y cuenta intentos por canal.
    const rows: HistoryStatusRow[] = await this.dataSource.query(
      `
        INSERT INTO "notifications"."notification_history" AS history (
          "user_id", "order_id", "outbox_job_id", "deduplication_key",
          "event_type", "channel", "status", "payload_version",
          "attempt_count", "correlation_id"
        ) VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, 1, $8)
        ON CONFLICT ("deduplication_key") DO UPDATE SET
          "status" = CASE
            WHEN history."status" = 'SENT' THEN 'SENT'
            ELSE 'PENDING'
          END,
          "attempt_count" = CASE
            WHEN history."status" = 'SENT' THEN history."attempt_count"
            ELSE history."attempt_count" + 1
          END,
          "sanitized_error_code" = CASE
            WHEN history."status" = 'SENT' THEN history."sanitized_error_code"
            ELSE NULL
          END,
          "updated_at" = CASE
            WHEN history."status" = 'SENT' THEN history."updated_at"
            ELSE clock_timestamp()
          END
        WHERE history."user_id" = EXCLUDED."user_id"
          AND history."order_id" = EXCLUDED."order_id"
          AND history."outbox_job_id" = EXCLUDED."outbox_job_id"
          AND history."channel" = EXCLUDED."channel"
          AND history."event_type" = EXCLUDED."event_type"
          AND history."payload_version" = EXCLUDED."payload_version"
        RETURNING "status";
      `,
      [
        attempt.userId,
        attempt.orderId,
        attempt.outboxJobId,
        attempt.deduplicationKey,
        attempt.eventType,
        attempt.channel,
        attempt.payloadVersion,
        attempt.correlationId,
      ],
    );

    const row = rows[0];
    if (!row) {
      throw new OutboxJobError('HANDLER_ERROR');
    }
    return row.status === 'SENT';
  }

  async markSent(deduplicationKey: string): Promise<void> {
    const rows: InsertedRow[] = await this.dataSource.query(
      `
        UPDATE "notifications"."notification_history"
        SET "status" = 'SENT',
            "sanitized_error_code" = NULL,
            "sent_at" = COALESCE("sent_at", clock_timestamp()),
            "updated_at" = clock_timestamp()
        WHERE "deduplication_key" = $1
        RETURNING "id";
      `,
      [deduplicationKey],
    );
    this.ensureUpdated(rows);
  }

  async markFailed(
    deduplicationKey: string,
    status: Extract<NotificationDeliveryStatus, 'PENDING' | 'FAILED'>,
    sanitizedErrorCode: string,
  ): Promise<void> {
    const rows: InsertedRow[] = await this.dataSource.query(
      `
        UPDATE "notifications"."notification_history"
        SET "status" = $2,
            "sanitized_error_code" = $3,
            "updated_at" = clock_timestamp()
        WHERE "deduplication_key" = $1
        RETURNING "id";
      `,
      [deduplicationKey, status, sanitizedErrorCode],
    );
    this.ensureUpdated(rows);
  }

  async markRecipientUnavailable(
    attempt: NotificationHistoryAttempt,
  ): Promise<void> {
    const rows: InsertedRow[] = await this.dataSource.query(
      `
        INSERT INTO "notifications"."notification_history" AS history (
          "user_id", "order_id", "outbox_job_id", "deduplication_key",
          "event_type", "channel", "status", "payload_version",
          "attempt_count", "sanitized_error_code", "correlation_id"
        ) VALUES ($1, $2, $3, $4, $5, $6, 'FAILED', $7, 0, 'RECIPIENT_UNAVAILABLE', $8)
        ON CONFLICT ("deduplication_key") DO UPDATE SET
          "status" = CASE WHEN history."status" = 'SENT' THEN 'SENT' ELSE 'FAILED' END,
          "sanitized_error_code" = CASE
            WHEN history."status" = 'SENT' THEN history."sanitized_error_code"
            ELSE 'RECIPIENT_UNAVAILABLE'
          END,
          "updated_at" = clock_timestamp()
        WHERE history."user_id" = EXCLUDED."user_id"
          AND history."order_id" = EXCLUDED."order_id"
          AND history."outbox_job_id" = EXCLUDED."outbox_job_id"
          AND history."channel" = EXCLUDED."channel"
        RETURNING "id";
      `,
      [
        attempt.userId,
        attempt.orderId,
        attempt.outboxJobId,
        attempt.deduplicationKey,
        attempt.eventType,
        attempt.channel,
        attempt.payloadVersion,
        attempt.correlationId,
      ],
    );
    this.ensureUpdated(rows);
  }

  private ensureUpdated(rows: InsertedRow[]): void {
    if (!rows[0]) {
      throw new OutboxJobError('HANDLER_ERROR');
    }
  }
}
