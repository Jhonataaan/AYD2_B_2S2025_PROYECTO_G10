import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ schema: 'support', name: 'incidents' })
export class IncidentEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'incident_number', type: 'varchar', length: 50, unique: true })
  incidentNumber!: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @Column({ name: 'customer_id', type: 'uuid' })
  customerId!: string;

  @Column({ type: 'varchar', length: 30 })
  type!: string;

  @Column({ type: 'varchar', length: 30, default: 'REPORTED' })
  status!: string;

  @Column({ type: 'text' })
  reason!: string;

  @Column({ name: 'evidence_url', type: 'text', nullable: true })
  evidenceUrl!: string | null;

  @Column({ name: 'resolution_notes', type: 'text', nullable: true })
  resolutionNotes!: string | null;

  @Column({ name: 'refund_amount', type: 'numeric', precision: 12, scale: 2, nullable: true })
  refundAmount!: string | null;

  @Column({ name: 'refund_currency', type: 'varchar', length: 3, default: 'GTQ' })
  refundCurrency!: string;

  @Column({ name: 'refund_payment_id', type: 'varchar', length: 100, nullable: true })
  refundPaymentId!: string | null;

  /** Referencia de compatibilidad al primer movimiento asociado a la incidencia. */
  @Column({ name: 'inventory_movement_id', type: 'varchar', length: 100, nullable: true })
  inventoryMovementId!: string | null;

  @Column({ name: 'assigned_agent_id', type: 'uuid', nullable: true })
  assignedAgentId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
