'use client';

import React from 'react';
import type { OrderStatusHistoryDto } from './types';
import { OrderStatusBadge } from './order-status-badge';

interface OrderTimelineProps {
  history: OrderStatusHistoryDto[];
}

export function OrderTimeline({ history }: OrderTimelineProps) {
  if (!history || history.length === 0) {
    return (
      <div className="text-sm text-slate-500 italic p-4 bg-slate-50 rounded-lg">
        No hay registros en la línea de tiempo de esta orden.
      </div>
    );
  }

  const sorted = [...history].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  return (
    <div className="relative pl-6 border-l-2 border-slate-200 space-y-6 my-4">
      {sorted.map((entry, index) => {
        const isLatest = index === sorted.length - 1;
        const formattedDate = new Date(entry.createdAt).toLocaleString('es-GT', {
          dateStyle: 'medium',
          timeStyle: 'short',
        });

        return (
          <div key={entry.id} className="relative group">
            {/* Timeline node */}
            <div
              className={`absolute -left-[31px] top-1 w-4 h-4 rounded-full border-2 ${isLatest
                  ? 'bg-blue-600 border-white ring-4 ring-blue-100'
                  : 'bg-slate-300 border-white'
                }`}
            />

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <div className="flex items-center gap-2">
                <OrderStatusBadge status={entry.newStatus} size="sm" />
                {entry.previousStatus && (
                  <span className="text-xs text-slate-400">
                    (de {entry.previousStatus})
                  </span>
                )}
              </div>
              <time className="text-xs text-slate-400 font-mono">
                {formattedDate}
              </time>
            </div>

            {entry.reason && (
              <p className="text-sm text-slate-700 mt-1.5 font-medium">
                {entry.reason}
              </p>
            )}

            <div className="text-xs text-slate-400 mt-1 flex gap-3">
              <span>Actor: {entry.actorRole || 'SISTEMA'}</span>
              {entry.correlationId && (
                <span className="truncate max-w-[200px]" title={entry.correlationId}>
                  Corr: {entry.correlationId}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
