import React from 'react';
import type { IncidentType } from '../model/incident.types';

interface IncidentTypeBadgeProps {
  type: IncidentType;
  size?: 'sm' | 'md';
}

const TYPE_CONFIG: Record<
  IncidentType,
  { label: string; bg: string; text: string; icon: React.ReactNode }
> = {
  RETURN: {
    label: 'Devolución / Reembolso',
    bg: 'bg-indigo-50 border-indigo-200',
    text: 'text-indigo-800',
    icon: (
      <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
      </svg>
    ),
  },
  CHANGE: {
    label: 'Cambio de Producto',
    bg: 'bg-cyan-50 border-cyan-200',
    text: 'text-cyan-800',
    icon: (
      <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </svg>
    ),
  },
  DELIVERY_CHANGE: {
    label: 'Cambio de Entrega',
    bg: 'bg-amber-50 border-amber-200',
    text: 'text-amber-800',
    icon: (
      <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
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
    icon: (
      <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 7h10v10H7z" />
      </svg>
    ),
  };

  const sizeClasses = {
    sm: 'text-[10px] px-2 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-1 gap-1.5',
  }[size];

  return (
    <span
      className={`inline-flex items-center font-medium rounded-lg border ${config.bg} ${config.text} ${sizeClasses}`}
    >
      {config.icon}
      <span>{config.label}</span>
    </span>
  );
}

