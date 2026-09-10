'use client';

import React from 'react';
import { RoleGuard } from '../../ui/role-guard';

export default function AdminSimulatorsPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <div className="space-y-6">
        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-6">
          <span className="text-xs font-bold uppercase tracking-wider text-rose-700">
            Administración Técnica & QA
          </span>
          <h1 className="mt-1 text-2xl font-black text-slate-900">
            Control de Simuladores e Integraciones
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Panel de control para inyección de fallos, configuración de latencia y monitoreo de los 6 adaptadores externos (PayKlik, LogiExpress, SAT, AS/400, POS, Messaging).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { name: 'PayKlik', status: 'Activo', desc: 'Pasarela de pagos REST (800ms - 5s latencia)' },
            { name: 'LogiExpress', status: 'Activo', desc: 'Emisión de guías (1/50 timeout rate)' },
            { name: 'SAT', status: 'Activo', desc: 'Facturación FEL asíncrona (CUI + Serie)' },
            { name: 'ERP AS/400', status: 'Activo', desc: 'Sincronización batch cada 30 min (CSV/XML)' },
            { name: 'POS (32 Tiendas)', status: 'Activo', desc: 'Eventos hacia terminales de tienda' },
            { name: 'Messaging', status: 'Activo', desc: 'Notificaciones SMS, Email y Push desacopladas' },
          ].map((sim) => (
            <div key={sim.name} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">{sim.name}</h2>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                  {sim.status}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500">{sim.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </RoleGuard>
  );
}
