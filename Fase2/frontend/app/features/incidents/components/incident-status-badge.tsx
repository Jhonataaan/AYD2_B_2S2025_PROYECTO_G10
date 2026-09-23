import React from 'react';
import type { IncidentStatus } from '../model/incident.types';

interface IncidentStatusBadgeProps {
  status: IncidentStatus;
  size?: 'sm' | 'md' | 'lg';
}

const STATUS_CONFIG: Record<
  IncidentStatus,
  { label: string; bg: string; text: string; dot: string }
> = {
  REPORTED: {
    label: 'Reportada',
    bg: 'bg-amber-50 border-amber-200',
    text: 'text-amber-800',
    dot: 'bg-amber-500',
  },
  APPROVED: {
    label: 'Aprobada',
    bg: 'bg-blue-50 border-blue-200',
    text: 'text-blue-800',
    dot: 'bg-blue-500',
  },
  REJECTED: {
    label: 'Rechazada',
    bg: 'bg-rose-50 border-rose-200',
    text: 'text-rose-800',
    dot: 'bg-rose-500',
  },
  PROCESSED: {
    label: 'Procesada y Compensada',
    bg: 'bg-emerald-50 border-emerald-200',
    text: 'text-emerald-800',
    dot: 'bg-emerald-500',
  },
  COMPENSATING_PENDING: {
    label: 'Compensación Pendiente',
    bg: 'bg-purple-50 border-purple-200',
    text: 'text-purple-800',
    dot: 'bg-purple-500 animate-pulse',
  },
  CANCELLED: {
    label: 'Cancelada',
    bg: 'bg-slate-100 border-slate-300',
    text: 'text-slate-700',
    dot: 'bg-slate-400',
  },
};

export function IncidentStatusBadge({
  status,
  size = 'md',
}: IncidentStatusBadgeProps) {
  const config = STATUS_CONFIG[status] || {
    label: status,
    bg: 'bg-slate-100 border-slate-300',
    text: 'text-slate-700',
    dot: 'bg-slate-400',
  };

  const sizeClasses = {
    sm: 'text-[10px] px-2 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-1 gap-1.5',
    lg: 'text-sm px-3 py-1.5 gap-2',
  }[size];

  return (
    <span
      className={`inline-flex items-center font-semibold rounded-full border ${config.bg} ${config.text} ${sizeClasses}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
      {config.label}
    </span>
  );
}
