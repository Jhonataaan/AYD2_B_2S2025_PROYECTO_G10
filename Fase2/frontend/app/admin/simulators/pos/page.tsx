'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { RoleGuard } from '../../../features/auth';
import {
  POS_SCENARIOS,
  POS_STORE_IDS,
  usePosSimulatorHealth,
  usePosStoreEvents,
  usePosStoreScenario,
  type PosScenarioType,
} from '../../../features/pos-simulator';

const SCENARIO_LABELS: Record<PosScenarioType, string> = {
  SUCCESS: 'SUCCESS — todo funciona con normalidad',
  HTTP_500: 'HTTP_500 — error interno de la tienda',
  TIMEOUT: 'TIMEOUT — la tienda no responde a tiempo',
  OFFLINE: 'OFFLINE — tienda fuera de línea',
  DUPLICATE_ACK: 'DUPLICATE_ACK — la tienda marca el evento como ya recibido',
};

const EVENTS_PAGE_SIZE = 10;

export default function AdminPosSimulatorPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <PosSimulatorPanel />
    </RoleGuard>
  );
}

function PosSimulatorPanel() {
  const [selectedStoreId, setSelectedStoreId] = useState(POS_STORE_IDS[0]);
  const [page, setPage] = useState(1);
  const [formScenario, setFormScenario] = useState<PosScenarioType>('HTTP_500');
  const [formDelayMs, setFormDelayMs] = useState('0');
  const [formAffected, setFormAffected] = useState('');

  const { health, isLoading: isHealthLoading } = usePosSimulatorHealth();
  const {
    scenario,
    isLoading: isScenarioLoading,
    applyScenario,
    isApplying,
    applyError,
    resetStore,
    isResetting,
  } = usePosStoreScenario(selectedStoreId);
  const {
    events,
    meta,
    isLoading: isEventsLoading,
    isFetching: isEventsFetching,
  } = usePosStoreEvents(selectedStoreId, page, EVENTS_PAGE_SIZE);

  function handleSelectStore(storeId: string) {
    setSelectedStoreId(storeId);
    setPage(1);
  }

  async function handleApply() {
    await applyScenario({
      scenario: formScenario,
      delayMs: formDelayMs ? Number(formDelayMs) : 0,
      affectedRequests: formAffected ? Number(formAffected) : null,
    });
  }

  async function handleRevertToSuccess() {
    await applyScenario({
      scenario: 'SUCCESS',
      delayMs: 0,
      affectedRequests: null,
    });
  }

  async function handleReset() {
    await resetStore();
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-rose-700">
              Administración Técnica & QA
            </span>
            <h1 className="mt-1 text-2xl font-black text-slate-900">
              Simulador POS — Control de Escenarios
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Inyecta fallos, latencia y duplicados hacia una tienda específica
              sin afectar las otras 31. Este panel llama al proxy técnico de
              SGO-Logic; el navegador nunca contacta al contenedor POS
              directamente.
            </p>
          </div>
          <Link
            href="/admin/simulators"
            className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
          >
            ← Volver a Simuladores
          </Link>
        </div>

        <div className="mt-4 flex items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600">
            Salud del contenedor:
          </span>
          {isHealthLoading ? (
            <span className="text-slate-400">Consultando…</span>
          ) : (
            <HealthBadge status={health?.status ?? 'down'} />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
            Tienda (STORE-01 a STORE-32)
          </h2>
          <div className="grid max-h-80 grid-cols-4 gap-1.5 overflow-y-auto pr-1 lg:grid-cols-3">
            {POS_STORE_IDS.map((storeId) => (
              <button
                key={storeId}
                type="button"
                onClick={() => handleSelectStore(storeId)}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                  storeId === selectedStoreId
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {storeId.replace('STORE-', '')}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Escenario de {selectedStoreId}
              </h2>
              {isScenarioLoading ? (
                <span className="text-xs text-slate-400">Cargando…</span>
              ) : (
                <ScenarioBadge scenario={scenario?.scenario ?? 'SUCCESS'} />
              )}
            </div>

            {scenario && (
              <p className="mb-4 text-xs text-slate-500">
                Delay actual: <strong>{scenario.delayMs} ms</strong> ·
                Próximas solicitudes afectadas:{' '}
                <strong>
                  {scenario.affectedRequests === null
                    ? 'indefinido'
                    : scenario.affectedRequests}
                </strong>
              </p>
            )}

            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-600">
                Escenario a aplicar
                <select
                  value={formScenario}
                  onChange={(event) =>
                    setFormScenario(event.target.value as PosScenarioType)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                >
                  {POS_SCENARIOS.map((value) => (
                    <option key={value} value={value}>
                      {SCENARIO_LABELS[value]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-600">
                Delay (ms)
                <input
                  type="number"
                  min={0}
                  value={formDelayMs}
                  onChange={(event) => setFormDelayMs(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                />
              </label>

              <label className="text-xs font-semibold text-slate-600">
                Próximas solicitudes afectadas
                <input
                  type="number"
                  min={1}
                  placeholder="Indefinido"
                  value={formAffected}
                  onChange={(event) => setFormAffected(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                />
              </label>
            </div>

            {applyError && (
              <p className="mb-3 text-xs font-semibold text-rose-600">
                {applyError}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleApply}
                disabled={isApplying}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {isApplying ? 'Aplicando…' : 'Aplicar'}
              </button>
              <button
                type="button"
                onClick={handleRevertToSuccess}
                disabled={isApplying}
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-bold uppercase tracking-wider text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
              >
                Volver a SUCCESS
              </button>
              <button
                type="button"
                onClick={handleReset}
                disabled={isResetting}
                className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
              >
                {isResetting ? 'Reiniciando…' : 'Reset'}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Historial de eventos — {selectedStoreId}
              </h2>
              {isEventsFetching && (
                <span className="text-xs text-slate-400">Actualizando…</span>
              )}
            </div>

            {isEventsLoading ? (
              <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
            ) : events.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                Sin eventos registrados para esta tienda.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500">
                      <th className="pb-2 font-semibold">Event ID</th>
                      <th className="pb-2 font-semibold">Tienda</th>
                      <th className="pb-2 font-semibold">Fecha</th>
                      <th className="pb-2 font-semibold">ACK</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {events.map((event) => (
                      <tr key={event.eventId}>
                        <td className="py-2 font-mono">{event.eventId}</td>
                        <td className="py-2">{event.storeId}</td>
                        <td className="py-2">
                          {new Date(event.receivedAt).toLocaleString('es-GT')}
                        </td>
                        <td className="py-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                              event.duplicate
                                ? 'border-amber-200 bg-amber-50 text-amber-700'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {event.duplicate ? 'ACK (duplicado)' : 'ACK'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {meta.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page <= 1}
                  className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Anterior
                </button>
                <span>
                  Página {meta.page} de {meta.totalPages}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPage((current) => Math.min(meta.totalPages, current + 1))
                  }
                  disabled={page >= meta.totalPages}
                  className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Siguiente
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function HealthBadge({ status }: { status: 'ok' | 'ready' | 'down' }) {
  if (status === 'down') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> No disponible
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Activo
    </span>
  );
}

function ScenarioBadge({ scenario }: { scenario: PosScenarioType }) {
  const isHealthy = scenario === 'SUCCESS';
  return (
    <span
      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
        isHealthy
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : 'border-amber-200 bg-amber-50 text-amber-700'
      }`}
    >
      {scenario}
    </span>
  );
}
