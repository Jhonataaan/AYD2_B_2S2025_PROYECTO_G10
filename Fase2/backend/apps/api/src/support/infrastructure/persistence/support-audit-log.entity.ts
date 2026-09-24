import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ schema: 'support', name: 'audit_logs' })
@Index('idx_support_audit_customer', ['subjectCustomerId'])
@Index('idx_support_audit_actor', ['actorUserId'])
@Index('idx_support_audit_correlation', ['correlationId'])
export class SupportAuditLogEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'session_id', type: 'uuid', nullable: true })
  sessionId!: string | null;

  @Column({ name: 'actor_user_id', type: 'uuid' })
  actorUserId!: string;

  @Column({ name: 'subject_customer_id', type: 'uuid' })
  subjectCustomerId!: string;

  @Column({ type: 'varchar', length: 20, default: 'CALL_CENTER' })
  channel!: string;

  @Column({ type: 'varchar', length: 50 })
  action!: string;

  @Column({ name: 'correlation_id', type: 'varchar', length: 100, nullable: true })
  correlationId!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  metadata!: Record<string, unknown>;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
