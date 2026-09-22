import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  NotificationChannelName,
  NotificationDeliveryStatus,
} from '@sgo/contracts';

@Entity({ schema: 'notifications', name: 'notification_history' })
export class NotificationHistoryEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'order_id', type: 'uuid', nullable: true })
  orderId!: string | null;

  @Column({
    name: 'outbox_job_id',
    type: 'uuid',
    nullable: true,
    select: false,
  })
  outboxJobId!: string | null;

  @Column({
    name: 'deduplication_key',
    type: 'varchar',
    length: 200,
    select: false,
  })
  deduplicationKey!: string;

  @Column({ name: 'event_type', type: 'varchar', length: 160 })
  eventType!: string;

  @Column({ type: 'varchar', length: 16 })
  channel!: NotificationChannelName;

  @Column({ type: 'varchar', length: 16 })
  status!: NotificationDeliveryStatus;

  @Column({ name: 'payload_version', type: 'smallint' })
  payloadVersion!: number;

  @Column({ name: 'attempt_count', type: 'integer' })
  attemptCount!: number;

  @Column({
    name: 'sanitized_error_code',
    type: 'varchar',
    length: 80,
    nullable: true,
  })
  sanitizedErrorCode!: string | null;

  @Column({
    name: 'correlation_id',
    type: 'varchar',
    length: 128,
    nullable: true,
  })
  correlationId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt!: Date | null;
}
