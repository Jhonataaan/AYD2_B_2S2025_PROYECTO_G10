'use client';

import React from 'react';
import Link from 'next/link';
import { RoleGuard } from '../features/auth';

export default function OperationsPage() {
  return (
    <RoleGuard allowedRoles={['LOGISTICS', 'ADMIN']}>
      <div className="mx-auto max-w-5xl space-y-8 pb-16 pt-4 px-4 sm:px-6">
        <div className="space-y-1 border-b border-slate-200 pb-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
            <span className="h-2 w-2 rounded-full bg-slate-900" />
            <span>Módulos Operativos SGO</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
            Centro de Operaciones y Logística
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Gestión de inventario físico, reservas de stock, facturación SAT y despacho de pedidos.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          <Link
            href="/operations/shipments"
            className="group rounded-3xl border border-slate-200 bg-white p-6 shadow-sm hover:shadow-md hover:border-slate-300 transition space-y-3 block"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 text-xs font-black uppercase tracking-wider group-hover:scale-105 transition">
              LOG
            </div>
            <h2 className="text-base font-bold text-slate-900 group-hover:text-blue-600 transition">
              Bandeja de Despachos
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Monitorea preparación de paquetes, emisión de guías con LogiExpress, incidencias y rastreo de entregas.
            </p>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 pt-2">
              Ir a Despachos →
            </span>
          </Link>

          <Link
            href="/operations/inventory"
            className="group rounded-3xl border border-slate-200 bg-white p-6 shadow-sm hover:shadow-md hover:border-slate-300 transition space-y-3 block"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 text-xs font-black uppercase tracking-wider group-hover:scale-105 transition">
              INV
            </div>
            <h2 className="text-base font-bold text-slate-900 group-hover:text-amber-600 transition">
              Gestión de Inventario
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Existencias por Centro de Distribución y Tienda física, balances disponibles y reservas activas.
            </p>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 pt-2">
              Ver Inventario →
            </span>
          </Link>

          <Link
            href="/operations/invoices"
            className="group rounded-3xl border border-slate-200 bg-white p-6 shadow-sm hover:shadow-md hover:border-slate-300 transition space-y-3 block"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 text-xs font-black uppercase tracking-wider group-hover:scale-105 transition">
              SAT
            </div>
            <h2 className="text-base font-bold text-slate-900 group-hover:text-emerald-600 transition">
              Facturación SAT
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Consulta de DTEs emitidos, certificación fiscal FEL, reintentos y bitácora de documentos tributarios.
            </p>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 pt-2">
              Ver Facturas →
            </span>
          </Link>
        </div>
      </div>
    </RoleGuard>
  );
}
