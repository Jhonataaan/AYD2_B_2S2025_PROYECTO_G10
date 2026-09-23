'use client';

import React from 'react';
import Link from 'next/link';
import { useLogiExpressSimulatorHealth } from '../hooks/use-logiexpress-simulator-health';
import { LogiexpressScenarioControls } from './logiexpress-scenario-controls';
import { LogiexpressShipmentsTable } from './logiexpress-shipments-table';
import { LogiexpressWebhooksHistory } from './logiexpress-webhooks-history';

export function LogiexpressSimulatorPanel() {
  const { health, isLoading, error, refetchHealth } =
    useLogiExpressSimulatorHealth();

  const isHealthy = health?.status === 'ok';

  return (
    <div className="space-y-6">
      {/* Navegacion */}
      <div className="flex items-center justify-between">
        <div>
          <Link
            href="/admin/simulators"
            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:text-rose-800"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Volver a Simuladores
          </Link>
          <h1 className="mt-1 text-2xl font-black text-slate-900">
            Simulador LogiExpress y Adaptador REST
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Control técnico para emisión de guías de entrega a domicilio y recepción de webhooks firmados HMAC-SHA256.
          </p>
        </div>

        {/* Badge de estado del contenedor */}
        <div className="flex items-center gap-2">
          {isLoading ? (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
              Verificando contenedor...
            </span>
          ) : isHealthy ? (
            <div className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs font-bold text-emerald-800">
                Contenedor Activo (Puerto 3000)
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3 py-1">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              <span className="text-xs font-bold text-rose-800">
                Simulador No Disponible
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Tarjetas de metricas rapidas de salud */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Escenario Vigente
          </span>
          <p className="mt-1 text-base font-black text-slate-900">
            {health?.activeScenario ?? 'SUCCESS'}
          </p>
          <span className="mt-1 block text-[11px] text-slate-500">
            Inyectado en la API del simulador
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Total Envíos Emitidos
          </span>
          <p className="mt-1 text-base font-black text-slate-900">
            {health?.totalShipments ?? 0}
          </p>
          <span className="mt-1 block text-[11px] text-slate-500">
            Persistidos en la memoria del servicio
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Webhooks Disparados
          </span>
          <p className="mt-1 text-base font-black text-slate-900">
            {health?.totalWebhooksSent ?? 0}
          </p>
          <span className="mt-1 block text-[11px] text-slate-500">
            Transmitidos con firma HMAC-SHA256
          </span>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          <div className="flex items-center justify-between">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => refetchHealth()}
              className="rounded-lg border border-rose-300 px-2 py-1 text-[11px] font-bold text-rose-900 hover:bg-rose-100"
            >
              Reintentar Conexión
            </button>
          </div>
        </div>
      )}

      {/* Controles de Escenarios */}
      <LogiexpressScenarioControls />

      {/* Tabla de Envios con Detalle y Disparador de Webhooks */}
      <LogiexpressShipmentsTable />

      {/* Historial de Webhooks Emitidos */}
      <LogiexpressWebhooksHistory />
    </div>
  );
}
