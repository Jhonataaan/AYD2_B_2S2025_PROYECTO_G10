import type {
  OutboxJobAttemptStatus,
  OutboxJobStatus,
} from '../model/outbox.types';

type OutboxStatus = OutboxJobAttemptStatus | OutboxJobStatus;

const STATUS_PRESENTATION: Record<
  OutboxStatus,
  { label: string; className: string }
> = {
  PENDING: {
    label: 'Pendiente',
    className: 'border-slate-200 bg-slate-50 text-slate-700',
  },
  PROCESSING: {
    label: 'En proceso',
    className: 'border-cyan-200 bg-cyan-50 text-cyan-700',
  },
  RETRY_SCHEDULED: {
    label: 'Reprogramado',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  SUCCESS: {
    label: 'Completado',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  DEAD_LETTER: {
    label: 'Dead letter',
    className: 'border-rose-200 bg-rose-50 text-rose-700',
  },
  LEASE_EXPIRED: {
    label: 'Lease expirado',
    className: 'border-orange-200 bg-orange-50 text-orange-800',
  },
};

export function getOutboxStatusLabel(status: OutboxStatus): string {
  return STATUS_PRESENTATION[status].label;
}

export function OutboxStatusBadge({ status }: { status: OutboxStatus }) {
  const presentation = STATUS_PRESENTATION[status];

  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold ${presentation.className}`}
    >
      {presentation.label}
    </span>
  );
}
