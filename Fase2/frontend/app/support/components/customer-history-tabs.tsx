'use client';

import React from 'react';

interface SessionData {
  id: string;
  agentId: string;
  agentName: string;
  channel: string;
  status: string;
  correlationId: string;
  notes?: string;
  startedAt: string;
  endedAt?: string;
}

interface AuditLogData {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  channel: string;
  correlationId?: string;
  createdAt: string;
}

interface CustomerHistoryTabsProps {
  recentSessions: SessionData[];
  recentAuditLogs: AuditLogData[];
}

export function CustomerHistoryTabs({
  recentSessions,
  recentAuditLogs,
}: CustomerHistoryTabsProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Recent Sessions */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700 mb-4">
          Historial de Atención Telefónica
        </h3>

        {recentSessions.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">No hay sesiones de atención registradas previamente.</p>
        ) : (
          <div className="space-y-3">
            {recentSessions.map((s) => (
              <div key={s.id} className="rounded-xl border border-slate-100 bg-slate-50/50 p-3.5 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">Agente: {s.agentName}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    s.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                  }`}>
                    {s.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Inicio: {new Date(s.startedAt).toLocaleString('es-GT')}
                  {s.endedAt && ` · Fin: ${new Date(s.endedAt).toLocaleTimeString('es-GT')}`}
                </p>
                {s.notes && <p className="text-xs text-slate-600 italic">"{s.notes}"</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audit Logs */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700 mb-4">
          Registro de Auditoría (Trazabilidad)
        </h3>

        {recentAuditLogs.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">No hay registros de auditoría aún.</p>
        ) : (
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {recentAuditLogs.map((a) => (
              <div key={a.id} className="flex items-center justify-between text-xs py-2 border-b border-slate-100 last:border-0">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900">{a.action}</div>
                  <div className="text-[11px] text-slate-500">Por {a.actorName} ({a.channel})</div>
                </div>
                <span className="text-[10px] text-slate-400">
                  {new Date(a.createdAt).toLocaleTimeString('es-GT')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
