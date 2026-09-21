'use client';

import { useState } from 'react';
import type {
  MessagingChannel,
  MessagingScenarioState,
  MessagingScenarioType,
  SetMessagingScenarioInput,
} from '../model/messaging-simulator.types';

const SCENARIO_LABELS: Record<MessagingScenarioType, string> = {
  SUCCESS: 'SUCCESS — funcionamiento normal',
  HTTP_500: 'HTTP_500 — error interno',
  TIMEOUT: 'TIMEOUT — demora controlada',
  CHANNEL_DOWN: 'CHANNEL_DOWN — canal no disponible',
  FAIL_FIRST_N: 'FAIL_FIRST_N — fallos antes de aceptar',
};

interface MessagingScenarioControlsProps {
  channel: MessagingChannel;
  scenario: MessagingScenarioState | null;
  isLoading: boolean;
  error: string | null;
  applyError: string | null;
  resetError: string | null;
  isApplying: boolean;
  isResetting: boolean;
  applyScenario: (input: SetMessagingScenarioInput) => Promise<unknown>;
  resetChannel: () => Promise<unknown>;
  onResetComplete: () => void;
}

export function MessagingScenarioControls({
  channel,
  scenario,
  isLoading,
  error,
  applyError,
  resetError,
  isApplying,
  isResetting,
  applyScenario,
  resetChannel,
  onResetComplete,
}: MessagingScenarioControlsProps) {
  const [formScenario, setFormScenario] =
    useState<MessagingScenarioType | null>(null);
  const [formFailFirstN, setFormFailFirstN] = useState<string | null>(null);
  const [formDelayMs, setFormDelayMs] = useState<string | null>(null);
  const selectedScenario = formScenario ?? scenario?.scenario ?? 'SUCCESS';
  const failFirstNValue =
    formFailFirstN ?? String(scenario?.remainingFailures || 3);
  const delayMsValue = formDelayMs ?? String(scenario?.delayMs ?? 5000);
  const parsedFailFirstN = Number(failFirstNValue);
  const parsedDelayMs = Number(delayMsValue);
  const canApply =
    selectedScenario === 'FAIL_FIRST_N'
      ? Number.isInteger(parsedFailFirstN) &&
        parsedFailFirstN >= 1 &&
        parsedFailFirstN <= 1000
      : selectedScenario === 'TIMEOUT'
        ? Number.isInteger(parsedDelayMs) &&
          parsedDelayMs >= 0 &&
          parsedDelayMs <= 60_000
        : true;

  async function handleApply() {
    const input: SetMessagingScenarioInput = {
      scenario: selectedScenario,
      ...(selectedScenario === 'FAIL_FIRST_N'
        ? { failFirstN: parsedFailFirstN }
        : {}),
      ...(selectedScenario === 'TIMEOUT' ? { delayMs: parsedDelayMs } : {}),
    };
    try {
      await applyScenario(input);
    } catch {
      // El hook conserva el error para mostrarlo en el panel.
    }
  }

  async function handleReset() {
    if (
      window.confirm(
        `¿Reiniciar ${channel} y borrar su historial de mensajes del simulador?`,
      )
    ) {
      try {
        await resetChannel();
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
            Estado actual de {channel}
          </h3>
          {isLoading ? (
            <span className="text-xs text-slate-400">Cargando…</span>
          ) : scenario ? (
            <ScenarioBadge scenario={scenario.scenario} />
          ) : null}
        </div>
        {scenario && (
          <p className="text-xs text-slate-500">
            {scenario.scenario === 'FAIL_FIRST_N' && (
              <>
                Fallos restantes:{' '}
                <strong>{scenario.remainingFailures}</strong> ·{' '}
              </>
            )}
            {scenario.scenario === 'TIMEOUT' && (
              <>
                Demora simulada: <strong>{scenario.delayMs} ms</strong> ·{' '}
              </>
            )}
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
              setFormScenario(event.target.value as MessagingScenarioType)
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
            Cantidad de fallos (1 a 1000)
            <input
              type="number"
              min={1}
              max={1000}
              step={1}
              value={failFirstNValue}
              onChange={(event) => setFormFailFirstN(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </label>
        )}

        {selectedScenario === 'TIMEOUT' && (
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
            {isApplying ? 'Aplicando…' : 'Aplicar escenario'}
          </button>
          <button
            type="button"
            onClick={() => void handleReset()}
            disabled={isApplying || isResetting}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isResetting ? 'Reiniciando…' : 'Reiniciar canal e historial'}
          </button>
        </div>
        <p className="text-[11px] text-slate-500">
          Reiniciar borra el historial en memoria del canal seleccionado.
        </p>
      </div>
    </div>
  );
}

function ScenarioBadge({ scenario }: { scenario: MessagingScenarioType }) {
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

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('es-GT', {
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(date);
}
