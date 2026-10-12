'use client';

import { useState } from 'react';
import type {
  PayklikScenarioState,
  PayklikScenarioType,
  SetPayklikScenarioInput,
} from '../model/payklik-simulator.types';
import { formatTimestamp } from './payklik-format';

const SCENARIO_LABELS: Record<PayklikScenarioType, string> = {
  SUCCESS: 'SUCCESS — funcionamiento normal',
  REJECTED: 'REJECTED — el cobro es rechazado',
  HTTP_500: 'HTTP_500 — error interno',
  TIMEOUT_BEFORE_PROCESSING: 'TIMEOUT — demora sin procesar el cobro',
  TIMEOUT_AFTER_PROCESSING: 'TIMEOUT_AFTER_PROCESSING — cobra y pierde la respuesta',
  INTERMITTENT_FAILURE: 'INTERMITTENT_FAILURE — falla una de cada tres',
  FAIL_FIRST_N: 'FAIL_FIRST_N — fallan las primeras N solicitudes y luego acepta',
};

const TIMEOUT_SCENARIOS: readonly PayklikScenarioType[] = [
  'TIMEOUT_BEFORE_PROCESSING',
  'TIMEOUT_AFTER_PROCESSING',
];

interface PayklikScenarioControlsProps {
  scenario: PayklikScenarioState | null;
  isLoading: boolean;
  error: string | null;
  applyError: string | null;
  resetError: string | null;
  isApplying: boolean;
  isResetting: boolean;
  applyScenario: (input: SetPayklikScenarioInput) => Promise<unknown>;
  resetSimulator: () => Promise<unknown>;
  onResetComplete: () => void;
}

export function PayklikScenarioControls({
  scenario,
  isLoading,
  error,
  applyError,
  resetError,
  isApplying,
  isResetting,
  applyScenario,
  resetSimulator,
  onResetComplete,
}: PayklikScenarioControlsProps) {
  const [formScenario, setFormScenario] = useState<PayklikScenarioType | null>(
    null,
  );
  const [formFailFirstN, setFormFailFirstN] = useState<string | null>(null);
  const [formDelayMs, setFormDelayMs] = useState<string | null>(null);

  const selectedScenario = formScenario ?? scenario?.scenario ?? 'SUCCESS';
  const isTimeout = TIMEOUT_SCENARIOS.includes(selectedScenario);
  const failFirstNValue =
    formFailFirstN ?? String(scenario?.remainingFailures || 3);
  const delayMsValue = formDelayMs ?? String(scenario?.delayMs || 6000);
  const parsedFailFirstN = Number(failFirstNValue);
  const parsedDelayMs = Number(delayMsValue);
  const canApply =
    selectedScenario === 'FAIL_FIRST_N'
      ? Number.isInteger(parsedFailFirstN) &&
        parsedFailFirstN >= 1 &&
        parsedFailFirstN <= 1000
      : isTimeout
        ? Number.isInteger(parsedDelayMs) &&
          parsedDelayMs >= 0 &&
          parsedDelayMs <= 60_000
        : true;

  async function handleApply() {
    const input: SetPayklikScenarioInput = {
      scenario: selectedScenario,
      ...(selectedScenario === 'FAIL_FIRST_N'
        ? { failFirstN: parsedFailFirstN }
        : {}),
      ...(isTimeout ? { delayMs: parsedDelayMs } : {}),
    };
    try {
      await applyScenario(input);
      setFormScenario(null);
      setFormFailFirstN(null);
      setFormDelayMs(null);
    } catch {
      // El hook conserva el error para mostrarlo en el panel.
    }
  }

  async function handleReset() {
    if (
      window.confirm(
        '¿Reiniciar PayKlik? Se borran el escenario, los pagos y las llaves de idempotencia del simulador.',
      )
    ) {
      try {
        await resetSimulator();
        setFormScenario(null);
        setFormFailFirstN(null);
        setFormDelayMs(null);
        onResetComplete();
      } catch {
        // El hook conserva el error para mostrarlo en el panel.
      }
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Estado actual del simulador
          </h3>
          {isLoading ? (
            <span className="text-xs text-slate-400">Cargando…</span>
          ) : scenario ? (
            <ScenarioBadge scenario={scenario.scenario} />
          ) : null}
        </div>
        {scenario && (
          <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Solicitudes recibidas
              </dt>
              <dd className="mt-1 text-lg font-black text-slate-900">
                {scenario.requestCount}
              </dd>
            </div>
            {scenario.scenario === 'FAIL_FIRST_N' && (
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Fallos restantes
                </dt>
                <dd className="mt-1 text-lg font-black text-slate-900">
                  {scenario.remainingFailures}
                </dd>
              </div>
            )}
            {TIMEOUT_SCENARIOS.includes(scenario.scenario) && (
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Demora simulada
                </dt>
                <dd className="mt-1 text-lg font-black text-slate-900">
                  {scenario.delayMs} ms
                </dd>
              </div>
            )}
          </dl>
        )}
        {scenario && (
          <p className="mt-3 text-xs text-slate-500">
            Última actualización:{' '}
            <strong>{formatTimestamp(scenario.updatedAt)}</strong>
          </p>
        )}
        {error && <p className="mt-3 text-xs font-semibold text-rose-600">{error}</p>}
      </div>

      <div className="space-y-3 border-t border-slate-100 pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
        <label className="block text-xs font-semibold text-slate-600">
          Escenario a aplicar
          <select
            value={selectedScenario}
            onChange={(event) =>
              setFormScenario(event.target.value as PayklikScenarioType)
            }
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
          >
            {Object.entries(SCENARIO_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>

        {selectedScenario === 'FAIL_FIRST_N' && (
          <label className="block text-xs font-semibold text-slate-600">
            Cantidad de fallos N (1 a 1000)
            <input
              type="number"
              min={1}
              max={1000}
              step={1}
              value={failFirstNValue}
              onChange={(event) => setFormFailFirstN(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <span className="mt-1 block text-[11px] font-normal text-slate-500">
              Para ver recuperación con Outbox: configura N=2. Falla el cobro inicial,
              falla el primer intento del worker y el siguiente intento puede aprobar
              el mismo pago con la misma llave de idempotencia.
            </span>
          </label>
        )}

        {isTimeout && (
          <label className="block text-xs font-semibold text-slate-600">
            Demora (ms, 0 a 60000)
            <input
              type="number"
              min={0}
              max={60000}
              step={1}
              value={delayMsValue}
              onChange={(event) => setFormDelayMs(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <span className="mt-1 block text-[11px] font-normal text-slate-500">
              Use un valor mayor al timeout del adaptador (5 s) para provocar el
              corte.
            </span>
          </label>
        )}

        {(applyError || resetError) && (
          <p className="text-xs font-semibold text-rose-600">
            {applyError ?? resetError}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleApply()}
            disabled={!canApply || isApplying || isResetting}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isApplying ? 'Guardando…' : 'Guardar escenario'}
          </button>
          <button
            type="button"
            onClick={() => void handleReset()}
            disabled={isApplying || isResetting}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isResetting ? 'Reiniciando…' : 'Reiniciar simulador'}
          </button>
        </div>
        <p className="text-[11px] text-slate-500">
          Reiniciar borra en memoria los pagos, las llaves de idempotencia y el
          escenario activo.
        </p>
      </div>
    </div>
  );
}

function ScenarioBadge({ scenario }: { scenario: PayklikScenarioType }) {
  const isSuccess = scenario === 'SUCCESS';
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
        isSuccess ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
      }`}
    >
      {scenario}
    </span>
  );
}
