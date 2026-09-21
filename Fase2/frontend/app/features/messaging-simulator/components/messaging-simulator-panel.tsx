'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  MESSAGING_CHANNELS,
  type MessagingChannel,
} from '../model/messaging-simulator.types';
import { useMessagingMessages } from '../hooks/use-messaging-messages';
import { useMessagingScenario } from '../hooks/use-messaging-scenario';
import { useMessagingSimulatorHealth } from '../hooks/use-messaging-simulator-health';
import { MessagingMessageHistory } from './messaging-message-history';
import { MessagingScenarioControls } from './messaging-scenario-controls';

export function MessagingSimulatorPanel() {
  const [channel, setChannel] = useState<MessagingChannel>('EMAIL');
  const [page, setPage] = useState(1);
  const healthQuery = useMessagingSimulatorHealth();
  const scenarioQuery = useMessagingScenario(channel);
  const messagesQuery = useMessagingMessages(page);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-rose-700">
              Administración Técnica &amp; QA
            </span>
            <h1 className="mt-1 text-2xl font-black text-slate-900">
              Simulador Messaging — Control de escenarios
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Revisa el estado del simulador, configura fallos por canal y
              consulta el historial técnico. Los destinatarios y las variables
              de los mensajes no se exponen.
            </p>
          </div>
          <Link
            href="/admin/simulators"
            className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
          >
            ← Volver a Simuladores
          </Link>
        </div>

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
          <h2 className="text-sm font-bold text-slate-900">
            Canal y escenario
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Los cambios se aplican solo al canal seleccionado.
          </p>
        </div>
        <div className="mb-1 flex justify-start">
          <div
            className="flex w-full flex-wrap justify-center gap-2 sm:w-1/2"
            role="group"
            aria-label="Canal de mensajería"
          >
            {MESSAGING_CHANNELS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setChannel(value)}
                aria-pressed={value === channel}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  value === channel
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
        <MessagingScenarioControls
          key={channel}
          channel={channel}
          scenario={scenarioQuery.scenario}
          isLoading={scenarioQuery.isLoading}
          error={scenarioQuery.error}
          applyError={scenarioQuery.applyError}
          resetError={scenarioQuery.resetError}
          isApplying={scenarioQuery.isApplying}
          isResetting={scenarioQuery.isResetting}
          applyScenario={scenarioQuery.applyScenario}
          resetChannel={scenarioQuery.resetChannel}
          onResetComplete={() => setPage(1)}
        />
      </section>

      <MessagingMessageHistory
        messages={messagesQuery.messages}
        meta={messagesQuery.meta}
        page={page}
        isLoading={messagesQuery.isLoading}
        isFetching={messagesQuery.isFetching}
        error={messagesQuery.error}
        onPageChange={setPage}
      />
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
