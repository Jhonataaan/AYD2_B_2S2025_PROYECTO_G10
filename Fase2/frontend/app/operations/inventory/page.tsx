'use client';

import React from 'react';
import { RoleGuard } from '../../ui/role-guard';

export default function OperationsInventoryPage() {
  return (
    <RoleGuard allowedRoles={['LOGISTICS', 'ADMIN']}>
      <div className="space-y-6">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-6">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
            Operaciones & Logística
          </span>
          <h1 className="mt-1 text-2xl font-black text-slate-900">
            Inventario Centralizado y Despacho
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Visibilidad unificada de existencias en los 2 Centros de Distribución y 32 tiendas. Control de reservas activas y emisión de guías de despacho.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="text-xs font-semibold text-slate-500">Centros de Distribución</span>
            <p className="mt-2 text-2xl font-black text-slate-900">2 Activos</p>
            <p className="text-xs text-emerald-600 mt-1">CD Norte & CD Sur</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="text-xs font-semibold text-slate-500">Tiendas Físicas</span>
            <p className="mt-2 text-2xl font-black text-slate-900">32 Tiendas</p>
            <p className="text-xs text-slate-500 mt-1">Conectadas por POS</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="text-xs font-semibold text-slate-500">Reservas Activas</span>
            <p className="mt-2 text-2xl font-black text-slate-900">En tiempo real</p>
            <p className="text-xs text-cyan-600 mt-1">Auto-liberación por timeout</p>
          </div>
        </div>
      </div>
    </RoleGuard>
  );
}
