import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { OutboxJobStatus } from '../../domain/outbox-job-status.js';

@Entity({ schema: 'integration', name: 'outbox_jobs' })
export class OutboxJobEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'job_type', type: 'varchar', length: 160 })
  jobType!: string;

  @Column({ name: 'aggregate_type', type: 'varchar', length: 100 })
  aggregateType!: string;

  @Column({ name: 'aggregate_id', type: 'varchar', length: 128 })
  aggregateId!: string;

  @Column({ name: 'payload_version', type: 'smallint' })
  payloadVersion!: number;

  @Column({ type: 'jsonb', select: false })
  payload!: Record<string, unknown>;

  @Column({
    name: 'deduplication_key',
    type: 'varchar',
    length: 200,
    select: false,
  })
  deduplicationKey!: string;

  @Column({
    name: 'correlation_id',
    type: 'varchar',
    length: 128,
    nullable: true,
  })
  correlationId!: string | null;

  @Column({ type: 'varchar', length: 24 })
  status!: OutboxJobStatus;

  @Column({ name: 'attempt_count', type: 'integer' })
  attemptCount!: number;

  @Column({ name: 'attempts_in_cycle', type: 'integer' })
  attemptsInCycle!: number;

  @Column({ name: 'next_attempt_at', type: 'timestamptz' })
  nextAttemptAt!: Date;

  @Column({ name: 'lease_token', type: 'uuid', nullable: true, select: false })
  leaseToken!: string | null;

  @Column({
    name: 'lease_expires_at',
    type: 'timestamptz',
    nullable: true,
    select: false,
  })
  leaseExpiresAt!: Date | null;

  @Column({ name: 'last_error_sanitized', type: 'text', nullable: true })
  lastErrorSanitized!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true })
  processedAt!: Date | null;
}
