'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { RoleGuard } from '../../../features/auth';
import { useSessionStore } from '../../../features/auth/session/model/session.store';
import {
  ERP_SCENARIOS,
  useErpSimulator,
  erpSimulatorApi,
  type ErpScenarioType,
  type ErpImportRecord,
} from '../../../features/erp-simulator';

export default function AdminErpSimulatorPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <ErpSimulatorPanel />
    </RoleGuard>
  );
}

function ErpSimulatorPanel() {
  const {
    health,
    scenario,
    imports,
    isHealthLoading,
    isScenarioLoading,
    refetchAll,
    applyScenario,
    isApplying,
    applyError,
    reset,
    isResetting,
    resetError,
  } = useErpSimulator();

  const [selectedScenario, setSelectedScenario] = useState<ErpScenarioType>('ACCEPTED');
  const [failCountInput, setFailCountInput] = useState<number>(3);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<ErpImportRecord | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  useEffect(() => {
    if (scenario) {
      setSelectedScenario(scenario.scenario);
      if (scenario.failFirstNCount) {
        setFailCountInput(scenario.failFirstNCount);
      }
    }
  }, [scenario]);

  const handleApply = async () => {
    setFeedbackMessage(null);
    try {
      await applyScenario({
        scenario: selectedScenario,
        failFirstNCount: selectedScenario === 'FAIL_FIRST_N' ? failCountInput : undefined,
      });
      setFeedbackMessage('Escenario actualizado correctamente.');
    } catch {
      // Manejado por applyError
    }
  };

  const handleReset = async () => {
    setFeedbackMessage(null);
    try {
      await reset();
      setConfirmResetOpen(false);
      setSelectedRecord(null);
      setFeedbackMessage('Simulador ERP-Core reiniciado exitosamente.');
    } catch {
      // Manejado por resetError
    }
  };

  const handleDownload = async (record: ErpImportRecord) => {
    try {
      const token =
        useSessionStore.getState().accessToken ||
        (typeof window !== 'undefined' ? localStorage.getItem('sgo_access_token') : null);

      const url = erpSimulatorApi.getRawFileUrl(record.importId);
      const res = await fetch(url, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
      });

      if (!res.ok) throw new Error('Error al descargar el archivo del ERP');

      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      const ext = record.format === 'XML' ? 'xml' : 'csv';
      a.download = `erp-export-${record.importId}.${ext}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(blobUrl);
      document.body.removeChild(a);
    } catch (err: any) {
      alert(err.message || 'Error en la descarga');
    }
  };

  const isHealthy = health?.status === 'ok' || health?.status === 'ready';

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl">
      {/* Breadcrumb & Navigation */}
      <div className="flex items-center gap-2 text-sm text-slate-500 mb-4">
        <Link href="/admin/simulators" className="hover:text-blue-600">
          ← Volver al Hub de Simuladores
        </Link>
        <span>/</span>
        <span className="text-slate-800 font-medium">ERP-Core (AS/400)</span>
      </div>

      {/* Banner Informativo Obligatorio */}
      <div className="bg-amber-50 border-l-4 border-amber-500 p-4 rounded-r mb-6 shadow-sm">
        <div className="flex items-start">
          <div className="text-amber-800 text-sm">
            <p className="font-semibold text-amber-900">
              Aviso de Arquitectura Legacy: ERP-Core Simulator
            </p>
            <p>
              ERP-Core es una simulación del sistema <strong>AS/400</strong> existente. Procesa lotes
              periódicos de ventas en formatos CSV y XML, recalculando cantidades y totales,
              garantizando idempotencia ante reintentos de red.
            </p>
          </div>
        </div>
      </div>

      {/* Header & Status Cards */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Simulador ERP-Core (Receptor AS/400)
          </h1>
          <p className="text-slate-600 text-sm">
            Gestión técnica y monitoreo del adaptador de exportación hacia el ERP legacy
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => refetchAll()}
            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded bg-white hover:bg-slate-50 text-slate-700"
          >
            Actualizar datos
          </button>
          <button
            onClick={() => setConfirmResetOpen(true)}
            disabled={isResetting}
            className="px-3 py-1.5 text-xs font-medium bg-rose-600 text-white rounded hover:bg-rose-700 disabled:opacity-50"
          >
            {isResetting ? 'Reiniciando...' : 'Reiniciar Simulador'}
          </button>
        </div>
      </div>

      {/* Modal de confirmación de Reset */}
      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
            <h3 className="text-lg font-bold text-slate-900 mb-2">¿Confirmar reinicio de ERP-Core?</h3>
            <p className="text-sm text-slate-600 mb-6">
              Esta acción borrará todas las importaciones recibidas en el simulador y restablecerá el
              escenario a <strong>ACCEPTED</strong>.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setConfirmResetOpen(false)}
                className="px-4 py-2 text-sm font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                onClick={handleReset}
                disabled={isResetting}
                className="px-4 py-2 text-sm font-medium bg-rose-600 text-white rounded hover:bg-rose-700 disabled:opacity-50"
              >
                {isResetting ? 'Reiniciando...' : 'Sí, reiniciar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-white border rounded-lg p-4 shadow-sm">
          <span className="text-xs uppercase font-semibold text-slate-500">Estado del Contenedor</span>
          <div className="mt-2 flex items-center gap-2">
            <span
              className={`w-3 h-3 rounded-full ${
                isHealthy ? 'bg-emerald-500' : 'bg-rose-500 animate-pulse'
              }`}
            />
            <span className="font-bold text-slate-800">
              {isHealthLoading ? 'Consultando...' : isHealthy ? 'ONLINE (AS/400 Ready)' : 'OFFLINE'}
            </span>
          </div>
          <span className="text-xs text-slate-400 mt-1 block">
            {health?.service} • {health?.system || 'AS/400 Host'}
          </span>
        </div>

        <div className="bg-white border rounded-lg p-4 shadow-sm">
          <span className="text-xs uppercase font-semibold text-slate-500">Escenario Activo</span>
          <div className="mt-2">
            <span className="text-lg font-bold text-indigo-700">
              {isScenarioLoading ? '...' : scenario?.scenario}
            </span>
            {scenario?.scenario === 'FAIL_FIRST_N' && (
              <span className="text-xs text-slate-500 block">
                Falla {scenario.failFirstNCount} veces (Van: {scenario.currentFailCount || 0})
              </span>
            )}
          </div>
        </div>

        <div className="bg-white border rounded-lg p-4 shadow-sm">
          <span className="text-xs uppercase font-semibold text-slate-500">Total Importaciones</span>
          <div className="mt-2">
            <span className="text-2xl font-bold text-slate-900">{imports.length}</span>
            <span className="text-xs text-slate-500 ml-2">archivos procesados</span>
          </div>
        </div>
      </div>

      {/* Configuration & Controls */}
      <div className="bg-white border rounded-lg p-5 shadow-sm mb-6">
        <h2 className="text-base font-semibold text-slate-900 mb-4">
          Configuración de Escenarios de Simulación
        </h2>

        {feedbackMessage && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded">
            {feedbackMessage}
          </div>
        )}

        {(applyError || resetError) && (
          <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 text-sm rounded">
            {applyError || resetError}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Escenario de Ingesta
            </label>
            <select
              value={selectedScenario}
              onChange={(e) => setSelectedScenario(e.target.value as ErpScenarioType)}
              className="w-full border border-slate-300 rounded px-3 py-2 text-sm bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {ERP_SCENARIOS.map((sc) => (
                <option key={sc.type} value={sc.type}>
                  {sc.label} - {sc.description}
                </option>
              ))}
            </select>
          </div>

          {selectedScenario === 'FAIL_FIRST_N' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                Número de Fallos Iniciales (N)
              </label>
              <input
                type="number"
                min="1"
                max="10"
                value={failCountInput}
                onChange={(e) => setFailCountInput(parseInt(e.target.value, 10) || 1)}
                className="w-full border border-slate-300 rounded px-3 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <button
              onClick={handleApply}
              disabled={isApplying}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-sm font-medium disabled:opacity-50"
            >
              {isApplying ? 'Guardando escenario...' : 'Guardar escenario'}
            </button>
          </div>
        </div>
      </div>

      {/* Historial de Importaciones */}
      <div className="bg-white border rounded-lg shadow-sm overflow-hidden mb-6">
        <div className="p-4 border-b flex justify-between items-center">
          <h2 className="text-base font-semibold text-slate-900">
            Historial de Archivos Recibidos (CSV / XML)
          </h2>
          <span className="text-xs text-slate-500">Actualización en tiempo real</span>
        </div>

        {imports.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">
            No se han registrado importaciones en el simulador aún.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b text-xs text-slate-600 font-semibold uppercase">
                  <th className="p-3">Import ID / Lote</th>
                  <th className="p-3">Formato</th>
                  <th className="p-3">Checksum (SHA-256)</th>
                  <th className="p-3 text-right">Líneas</th>
                  <th className="p-3 text-right">Total Recalculado</th>
                  <th className="p-3">Estado</th>
                  <th className="p-3">Fecha</th>
                  <th className="p-3 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {imports.map((item) => (
                  <tr key={item.importId} className="hover:bg-slate-50">
                    <td className="p-3 font-mono text-xs text-slate-800 font-medium">
                      {item.importId}
                    </td>
                    <td className="p-3">
                      <span
                        className={`inline-flex px-2 py-0.5 text-xs font-semibold rounded ${
                          item.format === 'XML'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {item.format}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-xs text-slate-500" title={item.checksum}>
                      {item.checksum.slice(0, 12)}...
                    </td>
                    <td className="p-3 text-right font-medium">{item.lineCount}</td>
                    <td className="p-3 text-right font-semibold text-slate-900">
                      Q {item.totalCalculated?.toFixed(2) ?? '0.00'}
                    </td>
                    <td className="p-3">
                      <span
                        className={`inline-flex px-2 py-0.5 text-xs font-semibold rounded ${
                          item.status === 'RECEIVED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="p-3 text-xs text-slate-500 whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                    <td className="p-3 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => setSelectedRecord(item)}
                          className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
                        >
                          Detalle
                        </button>
                        <span>•</span>
                        <button
                          onClick={() => handleDownload(item)}
                          className="text-xs text-blue-600 hover:text-blue-800 font-medium"
                        >
                          Descargar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal / Drawer de Detalle y Discrepancias */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col p-6">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Detalle de Importación: {selectedRecord.importId}
                </h3>
                <p className="text-xs text-slate-500">
                  Formato: {selectedRecord.format} • Checksum:{' '}
                  <span className="font-mono">{selectedRecord.checksum}</span>
                </p>
              </div>
              <button
                onClick={() => setSelectedRecord(null)}
                className="text-slate-400 hover:text-slate-600 text-xl font-bold"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 pr-1">
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3 rounded text-sm">
                <div>
                  <span className="text-xs text-slate-500 block">Líneas / Ítems procesados</span>
                  <span className="font-bold text-slate-800">{selectedRecord.lineCount}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Total Recalculado por AS/400</span>
                  <span className="font-bold text-slate-800">
                    Q {selectedRecord.totalCalculated?.toFixed(2) ?? '0.00'}
                  </span>
                </div>
                {selectedRecord.declaredTotal !== undefined && (
                  <div>
                    <span className="text-xs text-slate-500 block">Total Declarado en Lote</span>
                    <span className="font-bold text-slate-800">
                      Q {selectedRecord.declaredTotal?.toFixed(2) ?? '0.00'}
                    </span>
                  </div>
                )}
                <div>
                  <span className="text-xs text-slate-500 block">Idempotency Key</span>
                  <span className="font-mono text-xs text-slate-700">
                    {selectedRecord.idempotencyKey || 'No provisto (usó checksum)'}
                  </span>
                </div>
              </div>

              {/* Discrepancias / Errores */}
              <div>
                <h4 className="text-xs font-semibold uppercase text-slate-700 mb-2">
                  Discrepancias y Errores Estructurales Detectados
                </h4>
                {selectedRecord.discrepancies.length === 0 ? (
                  <div className="p-3 bg-emerald-50 text-emerald-800 text-xs rounded border border-emerald-200">
                    ✓ Sin discrepancias: La estructura y los totales coinciden perfectamente con las
                    reglas AS/400.
                  </div>
                ) : (
                  <ul className="p-3 bg-rose-50 text-rose-800 text-xs rounded border border-rose-200 list-disc list-inside space-y-1">
                    {selectedRecord.discrepancies.map((disc, idx) => (
                      <li key={idx}>{disc}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Contenido Raw Preview */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <h4 className="text-xs font-semibold uppercase text-slate-700">
                    Archivo Recibido (Vista Previa)
                  </h4>
                  <button
                    onClick={() => handleDownload(selectedRecord)}
                    className="text-xs text-blue-600 hover:text-blue-800 font-medium"
                  >
                    Descargar archivo completo
                  </button>
                </div>
                <pre className="bg-slate-900 text-slate-100 p-3 rounded text-xs font-mono max-h-48 overflow-auto whitespace-pre-wrap">
                  {selectedRecord.rawContent}
                </pre>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                onClick={() => setSelectedRecord(null)}
                className="px-4 py-2 text-sm bg-slate-200 hover:bg-slate-300 text-slate-800 rounded font-medium"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
