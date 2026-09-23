import React from 'react';
import type { IncidentType } from '../model/incident.types';

interface IncidentTypeBadgeProps {
  type: IncidentType;
  size?: 'sm' | 'md';
}

const TYPE_CONFIG: Record<
  IncidentType,
  { label: string; bg: string; text: string; icon: string }
> = {
  RETURN: {
    label: 'Devolución / Reembolso',
    bg: 'bg-indigo-50 border-indigo-200',
    text: 'text-indigo-800',
    icon: '↩️',
  },
  CHANGE: {
    label: 'Cambio de Producto',
    bg: 'bg-cyan-50 border-cyan-200',
    text: 'text-cyan-800',
    icon: '🔄',
  },
  DELIVERY_CHANGE: {
    label: 'Cambio de Entrega',
    bg: 'bg-amber-50 border-amber-200',
    text: 'text-amber-800',
    icon: '📍',
  },
};

export function IncidentTypeBadge({
  type,
  size = 'md',
}: IncidentTypeBadgeProps) {
  const config = TYPE_CONFIG[type] || {
    label: type,
    bg: 'bg-slate-50 border-slate-200',
    text: 'text-slate-700',
    icon: '📌',
  };

  const sizeClasses = {
    sm: 'text-[10px] px-2 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-1 gap-1.5',
  }[size];

  return (
    <span
      className={`inline-flex items-center font-medium rounded-lg border ${config.bg} ${config.text} ${sizeClasses}`}
    >
      <span>{config.icon}</span>
      <span>{config.label}</span>
    </span>
  );
}
