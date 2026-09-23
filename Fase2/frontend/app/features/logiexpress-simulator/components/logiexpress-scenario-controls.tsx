'use client';

import React, { useState } from 'react';
import type {
  LogiExpressScenarioType,
} from '../model/logiexpress-simulator.types';
import { useLogiExpressScenario } from '../hooks/use-logiexpress-scenario';

interface ScenarioOption {
  value: LogiExpressScenarioType;
  label: string;
  badge: string;
  badgeColor: string;
  category: string;
  whatItDoes: string;
  whatItTests: string;
}

const SCENARIOS: ScenarioOption[] = [
  {
    value: 'SUCCESS',
    label: 'Operación Exitosa (SUCCESS)',
    badge: '201 Created',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    category: 'Flujo Normal',
    whatItDoes: 'Genera la guía de transporte al instante con un código de rastreo único (LOGI-XXXXXX) y estado CREATED.',
    whatItTests: 'Valida que SGO-Logic registre la guía correctamente en la orden y avance el despacho.',
  },
  {
    value: 'ADDRESS_REJECTED',
    label: 'Dirección Rechazada / Sin Cobertura (ADDRESS_REJECTED)',
    badge: '422 Unprocessable',
    badgeColor: 'bg-rose-100 text-rose-800 border-rose-300',
    category: 'Errores de Emisión de Guía',
    whatItDoes: 'Simula que la empresa de mensajería rechaza la solicitud porque la dirección del destinatario está fuera de cobertura o no existe.',
    whatItTests: 'Verifica que el sistema detecte la imposibilidad de entrega, marque la incidencia y no cree guías inválidas.',
  },
  {
    value: 'HTTP_500',
    label: 'Caída de Servidor del Proveedor (HTTP_500)',
    badge: '500 Server Error',
    badgeColor: 'bg-red-100 text-red-800 border-red-300',
    category: 'Errores de Emisión de Guía',
    whatItDoes: 'Simula una falla técnica interna grave o corte de servicio en los servidores de LogiExpress.',
    whatItTests: 'Verifica que SGO-Logic retenga la tarea en el Outbox para reintentarla sin perder la información ni colapsar la app.',
  },
  {
    value: 'TIMEOUT_AFTER_GUIDE',
    label: 'Conexión Congelada Post-Emisión (TIMEOUT_AFTER_GUIDE)',
    badge: 'Timeout Post-Guía',
    badgeColor: 'bg-amber-100 text-amber-800 border-amber-300',
    category: 'Errores de Concurrencia y Red',
    whatItDoes: 'LogiExpress crea y guarda la guía internamente, pero congela la respuesta de red hasta superar el tiempo límite de espera (timeout).',
    whatItTests: 'Prueba la idempotencia: SGO-Logic reintentará con la misma clave y el simulador le entregará la guía ya creada sin cobrar ni emitir dos guías.',
  },
  {
    value: 'FAIL_FIRST_N',
    label: 'Falla Transitoria con Recuperación (FAIL_FIRST_N)',
    badge: 'Falla N Veces',
    badgeColor: 'bg-amber-100 text-amber-800 border-amber-300',
    category: 'Errores de Concurrencia y Red',
    whatItDoes: 'Rechaza únicamente las primeras N solicitudes que reciba y a partir del intento N+1 responde con éxito normal.',
    whatItTests: 'Permite comprobar en vivo cómo los reintentos automáticos del Outbox logran recuperarse tras fallos intermitentes.',
  },
  {
    value: 'DUPLICATE_WEBHOOK',
    label: 'Notificación Duplicada (DUPLICATE_WEBHOOK)',
    badge: 'Webhook Duplicado',
    badgeColor: 'bg-purple-100 text-purple-800 border-purple-300',
    category: 'Pruebas de Webhooks Asíncronos',
    whatItDoes: 'Emite el mismo evento de actualización de envío 2 veces seguidas utilizando exactamente el mismo identificador (eventId).',
    whatItTests: 'Comprueba que SGO-Logic ignore el segundo mensaje duplicado y no procese dos veces el mismo cambio de estado.',
  },
  {
    value: 'OUT_OF_ORDER_WEBHOOK',
    label: 'Notificación Fuera de Orden (OUT_OF_ORDER_WEBHOOK)',
    badge: 'Timestamp Atrasado',
    badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    category: 'Pruebas de Webhooks Asíncronos',
    whatItDoes: 'Envía un webhook simulando un evento que ocurrió en el pasado (con fecha y estado previo al actual).',
    whatItTests: 'Verifica que SGO-Logic detecte el evento como extemporáneo y no permita que la orden retroceda a un estado anterior.',
  },
  {
    value: 'BAD_SIGNATURE',
    label: 'Firma Digital Inválida / Falsificada (BAD_SIGNATURE)',
    badge: 'Firma HMAC Corrupta',
    badgeColor: 'bg-red-100 text-red-800 border-red-300',
    category: 'Seguridad Criptográfica',
    whatItDoes: 'Envía una notificación webhook cuya firma de autenticidad HMAC-SHA256 no coincide con el contenido del mensaje.',
    whatItTests: 'Garantiza que la API de SGO-Logic rechace el mensaje con error 401 Unauthorized para protegerse contra suplantaciones.',
  },
];

export function LogiexpressScenarioControls() {
  const {
    scenario,
    isLoading,
    applyScenario,
    isApplying,
    applyError,
    resetSimulator,
    isResetting,
    resetError,
  } = useLogiExpressScenario();

  const [formScenario, setFormScenario] =
    useState<LogiExpressScenarioType | null>(null);
  const [formDelayMs, setFormDelayMs] = useState<number | null>(null);
  const [formAffectedRequests, setFormAffectedRequests] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const selectedScenario = formScenario ?? scenario?.scenario ?? 'SUCCESS';
  const delayMs = formDelayMs ?? scenario?.delayMs ?? 0;
  const affectedRequests =
    formAffectedRequests ??
    (scenario?.affectedRequests != null
      ? String(scenario.affectedRequests)
      : '1');

  const handleSave = async () => {
    setFeedbackMessage(null);
    try {
      const parsedRequests =
        selectedScenario === 'FAIL_FIRST_N'
          ? Math.max(1, Number.parseInt(affectedRequests, 10) || 1)
          : null;

      await applyScenario({
        scenario: selectedScenario,
        delayMs: Math.max(0, delayMs),
        affectedRequests: parsedRequests,
      });

      setFormScenario(null);
      setFormDelayMs(null);
      setFormAffectedRequests(null);
      setFeedbackMessage('Escenario actualizado exitosamente.');
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch {
      // Error handled by applyError in hook
    }
  };

  const handleReset = async () => {
    try {
      await resetSimulator();
      setShowResetConfirm(false);
      setFeedbackMessage('Simulador LogiExpress reiniciado a valores por defecto.');
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch {
      // Error handled by resetError in hook
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm animate-pulse">
        <div className="h-6 w-48 rounded bg-slate-200" />
        <div className="mt-4 h-24 rounded bg-slate-100" />
      </div>
    );
  }

  const currentOption =
    SCENARIOS.find((s) => s.value === selectedScenario) || SCENARIOS[0];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
            Configuración Activa
          </span>
          <h2 className="text-lg font-bold text-slate-900">
            Inyección de Escenarios LogiExpress
          </h2>
          <p className="text-xs text-slate-500">
            Controla las respuestas y el comportamiento del simulador logístico ante llamadas y webhooks.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowResetConfirm(true)}
          disabled={isResetting || isApplying}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50 sm:self-center"
        >
          <svg className="h-3.5 w-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          Reiniciar Simulador
        </button>
      </div>

      <div className="mt-6 space-y-4">
        <div>
          <label htmlFor="logiexpress-scenario-select" className="block text-xs font-semibold text-slate-700">
            Escenario de respuesta
          </label>
          <select
            id="logiexpress-scenario-select"
            value={selectedScenario}
            onChange={(e) =>
              setFormScenario(e.target.value as LogiExpressScenarioType)
            }
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm font-medium text-slate-900 shadow-sm transition focus:border-rose-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-rose-500"
          >
            {SCENARIOS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Resumen detallado del escenario seleccionado */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${currentOption.badgeColor}`}
              >
                {currentOption.badge}
              </span>
              <span className="text-xs font-bold text-slate-900">
                {currentOption.label}
              </span>
            </div>
            <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600">
              {currentOption.category}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
            <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
              <span className="block font-bold text-[11px] uppercase tracking-wider text-rose-800">
                ¿Qué hace el simulador?
              </span>
              <p className="mt-1 text-slate-600 leading-relaxed">
                {currentOption.whatItDoes}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
              <span className="block font-bold text-[11px] uppercase tracking-wider text-indigo-800">
                ¿Qué valida en el sistema?
              </span>
              <p className="mt-1 text-slate-600 leading-relaxed">
                {currentOption.whatItTests}
              </p>
            </div>
          </div>
        </div>

        {/* Parámetros adicionales */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="logiexpress-delay-input" className="block text-xs font-semibold text-slate-700">
              Latencia inducida (ms)
            </label>
            <input
              id="logiexpress-delay-input"
              type="number"
              min="0"
              step="100"
              value={delayMs}
              onChange={(e) => setFormDelayMs(Math.max(0, Number(e.target.value)))}
              placeholder="0"
              className="mt-1 block w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2 text-sm text-slate-900 shadow-sm transition focus:border-rose-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-rose-500"
            />
            <span className="mt-1 block text-[11px] text-slate-400">
              0 = respuesta inmediata. Mayor a 5000ms provocará timeout en el adaptador.
            </span>
          </div>

          {selectedScenario === 'FAIL_FIRST_N' && (
            <div>
              <label htmlFor="logiexpress-n-input" className="block text-xs font-semibold text-slate-700">
                Cantidad de solicitudes que fallarán (N)
              </label>
              <input
                id="logiexpress-n-input"
                type="number"
                min="1"
                max="50"
                value={affectedRequests}
                onChange={(e) => setFormAffectedRequests(e.target.value)}
                placeholder="1"
                className="mt-1 block w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2 text-sm text-slate-900 shadow-sm transition focus:border-rose-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-rose-500"
              />
              <span className="mt-1 block text-[11px] text-slate-400">
                Fallas consecutivas simuladas antes de retornar 201 exitoso.
              </span>
            </div>
          )}
        </div>

        {applyError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
            {applyError}
          </div>
        )}

        {resetError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
            {resetError}
          </div>
        )}

        {feedbackMessage && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
            {feedbackMessage}
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={isApplying || isResetting}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-700 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-rose-800 disabled:opacity-50"
          >
            {isApplying ? (
              <>
                <svg className="h-3.5 w-3.5 animate-spin text-white" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                Guardando...
              </>
            ) : (
              'Aplicar Escenario'
            )}
          </button>
        </div>
      </div>

      {/* Modal de confirmación para Reset */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              ¿Reiniciar simulador LogiExpress?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Esta acción borrará todas las guías generadas en memoria, reiniciará el historial de webhooks y restaurará el escenario por defecto (SUCCESS con latencia 0ms).
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                disabled={isResetting}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleReset}
                disabled={isResetting}
                className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-800 disabled:opacity-50"
              >
                {isResetting ? 'Reiniciando...' : 'Confirmar Reinicio'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
