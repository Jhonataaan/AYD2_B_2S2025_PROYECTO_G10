'use client';

import Link from 'next/link';
import { useState } from 'react';
import { usePayklikPayment, usePayklikPayments } from '../hooks/use-payklik-payments';
import { usePayklikScenario } from '../hooks/use-payklik-scenario';
import { usePayklikSimulatorHealth } from '../hooks/use-payklik-simulator-health';
import { PayklikPaymentDetail } from './payklik-payment-detail';
import { PayklikPaymentsTable } from './payklik-payments-table';
import { PayklikScenarioControls } from './payklik-scenario-controls';

export function PayklikSimulatorPanel() {
  const [page, setPage] = useState(1);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);
  const healthQuery = usePayklikSimulatorHealth();
  const scenarioQuery = usePayklikScenario();
  const paymentsQuery = usePayklikPayments(page);
  const detailQuery = usePayklikPayment(selectedPaymentId);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-rose-700">
              Administración Técnica &amp; QA
            </span>
            <h1 className="mt-1 text-2xl font-black text-slate-900">
              Simulador PayKlik — Control de escenarios
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Revisa el estado del simulador, provoca fallos de la pasarela de
              pagos y consulta las operaciones recibidas.
            </p>
          </div>
          <Link
            href="/admin/simulators"
            className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
          >
            ← Volver a Simuladores
          </Link>
        </div>

        <p
          role="note"
          className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800"
        >
          PayKlik es un proveedor ficticio de demostración: no procesa dinero
          real ni representa a ninguna entidad bancaria.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600">
            Salud del contenedor:
          </span>
          {healthQuery.isLoading ? (
            <span className="text-slate-400">Consultando…</span>
          ) : (
            <HealthBadge status={healthQuery.health?.status ?? 'down'} />
          )}
          {healthQuery.error && (
            <span className="text-rose-700">{healthQuery.error}</span>
          )}
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4">
          <h2 className="text-sm font-bold text-slate-900">Escenario</h2>
          <p className="mt-1 text-xs text-slate-500">
            El escenario aplica a los cobros y reembolsos nuevos. Las consultas
            siguen disponibles para poder conciliar un pago.
          </p>
        </div>
        <PayklikScenarioControls
          scenario={scenarioQuery.scenario}
          isLoading={scenarioQuery.isLoading}
          error={scenarioQuery.error}
          applyError={scenarioQuery.applyError}
          resetError={scenarioQuery.resetError}
          isApplying={scenarioQuery.isApplying}
          isResetting={scenarioQuery.isResetting}
          applyScenario={scenarioQuery.applyScenario}
          resetSimulator={scenarioQuery.resetSimulator}
          onResetComplete={() => {
            setPage(1);
            setSelectedPaymentId(null);
          }}
        />
      </section>

      <PayklikPaymentsTable
        payments={paymentsQuery.payments}
        meta={paymentsQuery.meta}
        page={page}
        selectedPaymentId={selectedPaymentId}
        isLoading={paymentsQuery.isLoading}
        isFetching={paymentsQuery.isFetching}
        error={paymentsQuery.error}
        onPageChange={setPage}
        onSelectPayment={setSelectedPaymentId}
      />

      {selectedPaymentId && (
        <PayklikPaymentDetail
          payment={detailQuery.payment}
          isLoading={detailQuery.isLoading}
          error={detailQuery.error}
          onClose={() => setSelectedPaymentId(null)}
        />
      )}
    </div>
  );
}

function HealthBadge({ status }: { status: 'ok' | 'ready' | 'down' }) {
  const isAvailable = status !== 'down';
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
        isAvailable
          ? 'bg-emerald-100 text-emerald-800'
          : 'bg-rose-100 text-rose-800'
      }`}
    >
      {isAvailable ? 'Disponible' : 'No disponible'}
    </span>
  );
}
