'use client';

import React from 'react';
import { RoleGuard } from '../../ui/role-guard';

export default function SupportCustomersPage() {
  return (
    <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
      <div className="space-y-6">
        <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-6">
          <span className="text-xs font-bold uppercase tracking-wider text-purple-700">
            Canal de Atención Telefónica
          </span>
          <h1 className="mt-1 text-2xl font-black text-slate-900">
            Gestión y Búsqueda de Clientes
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Módulo para agentes de Call Center. Permite identificar clientes por NIT, CUI o teléfono, consultar historial de compras y procesar pedidos en su nombre.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Búsqueda rápida de cliente</h2>
          <div className="mt-4 flex gap-3">
            <input
              type="text"
              placeholder="Buscar por NIT, CUI, teléfono o correo..."
              className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-purple-600 focus:outline-none"
            />
            <button className="rounded-xl bg-purple-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-purple-800">
              Buscar
            </button>
          </div>
        </div>
      </div>
    </RoleGuard>
  );
}
