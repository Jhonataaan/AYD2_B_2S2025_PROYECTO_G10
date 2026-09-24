import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { OutboxJobAttemptStatus } from '../../domain/outbox-job-attempt-status.js';

@Entity({ schema: 'integration', name: 'outbox_job_attempts' })
export class OutboxJobAttemptEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'job_id', type: 'uuid' })
  jobId!: string;

  @Column({ name: 'attempt_number', type: 'integer' })
  attemptNumber!: number;

  @Column({ type: 'varchar', length: 24 })
  status!: OutboxJobAttemptStatus;

  @Column({ name: 'started_at', type: 'timestamptz' })
  startedAt!: Date;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt!: Date | null;

  @Column({ name: 'error_sanitized', type: 'text', nullable: true })
  errorSanitized!: string | null;
}
