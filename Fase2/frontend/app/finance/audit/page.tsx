'use client';

import React from 'react';
import { RoleGuard } from '../../ui/role-guard';

export default function FinanceAuditPage() {
  return (
    <RoleGuard allowedRoles={['FINANCE', 'ADMIN']}>
      <div className="space-y-6">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-6">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Finanzas & Cumplimiento Fiscal
          </span>
          <h1 className="mt-1 text-2xl font-black text-slate-900">
            Auditoría de Pagos y Facturación SAT
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Consulta en &lt;1 segundo de la evidencia de cobros, historial inmutable de transacciones PayKlik, facturación FEL con la SAT y conciliación con el ERP AS/400.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Log de Auditoría Inmutable</h2>
          <p className="mt-1 text-xs text-slate-500">
            Cumplimiento normativo PCI: no se almacenan números completos de tarjeta ni CVV.
          </p>
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 font-semibold text-slate-900">
                <tr>
                  <th className="p-3">Fecha</th>
                  <th className="p-3">Canal</th>
                  <th className="p-3">Referencia / Orden</th>
                  <th className="p-3">Monto</th>
                  <th className="p-3">Resultado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="p-3" colSpan={5}>
                    <span className="text-slate-400 italic">No hay transacciones recientes en el log</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </RoleGuard>
  );
}
