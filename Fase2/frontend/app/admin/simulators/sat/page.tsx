'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { RoleGuard } from '../../../features/auth';
import {
    SAT_SCENARIOS,
    useSatSimulator,
    type SatScenarioType,
} from '../../../features/sat-simulator';

export default function AdminSatSimulatorPage() {
    return (
        <RoleGuard allowedRoles={['ADMIN']}>
        <SatSimulatorPanel />
        </RoleGuard>
    );
}

function SatSimulatorPanel() {
    const {
        health,
        scenario,
        invoices,
        isHealthLoading,
        isScenarioLoading,
        refetchAll,
        applyScenario,
        isApplying,
        applyError,
        reset,
        isResetting,
        resetError,
    } = useSatSimulator();

    const [selectedScenario, setSelectedScenario] = useState<SatScenarioType>('CERTIFIED');
    const [failCountInput, setFailCountInput] = useState<number>(3);
    const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
    const [selectedXml, setSelectedXml] = useState<string | null>(null);

    useEffect(() => {
        if (scenario) {
        setSelectedScenario(scenario.scenario);
        if (scenario.failFirstNCount) {
            setFailCountInput(scenario.failFirstNCount);
        }
        }
    }, [scenario]);

    async function handleSaveScenario(e: React.FormEvent) {
        e.preventDefault();
        try {
        setFeedbackMessage(null);
        const count = selectedScenario === 'FAIL_FIRST_N' ? Number(failCountInput) : undefined;
        await applyScenario({ scenario: selectedScenario, failFirstNCount: count });
        setFeedbackMessage('Escenario actualizado exitosamente.');
        } catch {
        // El error se maneja con applyError
        }
    }

    async function handleReset() {
        if (
        !window.confirm(
            '¿Deseas reiniciar el simulador SAT? Se limpiará el historial de facturas en memoria y el escenario volverá a CERTIFIED.',
        )
        ) {
        return;
        }
        try {
        setFeedbackMessage(null);
        await reset();
        setFeedbackMessage('Simulador SAT reiniciado correctamente.');
        } catch {
        // El error se maneja con resetError
        }
    }

    function handleDownloadXml(xml: string, fileName: string) {
        const blob = new Blob([xml], { type: 'application/xml' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
    }

    const isBusy = isApplying || isResetting || isHealthLoading || isScenarioLoading;

    return (
        <div className="container mx-auto p-6 max-w-6xl space-y-6">
        <div className="bg-amber-500/10 border-l-4 border-amber-500 p-4 rounded text-amber-900 dark:text-amber-200">
            <div className="flex items-center space-x-2">
            <span className="font-bold uppercase tracking-wider text-xs bg-amber-500 text-white px-2 py-0.5 rounded">
                Entorno Simulado
            </span>
            <p className="text-sm font-medium">
                Este módulo opera sobre el <strong>SAT Simulator</strong>. No representa certificación fiscal real ni afecta sistemas tributarios de producción.
            </p>
            </div>
        </div>

        <div className="flex items-center justify-between">
            <div>
            <h1 className="text-2xl font-bold tracking-tight">Simulador SAT</h1>
            <p className="text-sm text-slate-500">
                Control de escenarios y diagnóstico de documentos fiscales
            </p>
            </div>
            <div className="flex space-x-2">
            <Link
                href="/admin/simulators"
                className="px-4 py-2 text-sm font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
                ← Volver a simuladores
            </Link>
            <button
                onClick={() => refetchAll()}
                disabled={isBusy}
                className="px-4 py-2 text-sm font-medium bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 rounded hover:opacity-90 disabled:opacity-50"
            >
                Refrescar
            </button>
            </div>
        </div>

        {feedbackMessage && (
            <div className="p-3 text-sm rounded bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            {feedbackMessage}
            </div>
        )}

        {(applyError || resetError) && (
            <div className="p-3 text-sm rounded bg-rose-50 text-rose-800 dark:bg-rose-900/30 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            {applyError || resetError}
            </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-5 border border-slate-200 dark:border-slate-800 rounded-lg shadow-sm space-y-4">
            <h2 className="font-semibold text-lg border-b pb-2 border-slate-100 dark:border-slate-800">
                Estado del Contenedor
            </h2>
            <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center">
                <span className="text-slate-500">Servicio:</span>
                <span className="font-semibold">{health?.service || 'SAT'}</span>
                </div>
                <div className="flex justify-between items-center">
                <span className="text-slate-500">Salud:</span>
                <span
                    className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${
                    health?.status === 'ok' || health?.status === 'ready'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                        : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                    }`}
                >
                    {health?.status || (isHealthLoading ? 'Cargando...' : 'Desconocido')}
                </span>
                </div>
                <div className="flex justify-between items-center">
                <span className="text-slate-500">Escenario Activo:</span>
                <span className="font-mono text-xs font-bold bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">
                    {scenario?.scenario || 'CERTIFIED'}
                </span>
                </div>
                <div className="flex justify-between items-center">
                <span className="text-slate-500">Documentos Recibidos:</span>
                <span className="font-bold text-base">{invoices.length}</span>
                </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                onClick={handleReset}
                disabled={isResetting}
                className="w-full px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30 transition disabled:opacity-50"
                >
                {isResetting ? 'Reiniciando...' : 'Reiniciar Simulador (Reset)'}
                </button>
            </div>
            </div>

            <div className="md:col-span-2 p-5 border border-slate-200 dark:border-slate-800 rounded-lg shadow-sm space-y-4">
            <h2 className="font-semibold text-lg border-b pb-2 border-slate-100 dark:border-slate-800">
                Configurar Comportamiento
            </h2>
            <form onSubmit={handleSaveScenario} className="space-y-4">
                <div>
                <label className="block text-sm font-medium mb-1">
                    Seleccionar Escenario
                </label>
                <select
                    value={selectedScenario}
                    onChange={(e) => setSelectedScenario(e.target.value as SatScenarioType)}
                    className="w-full p-2.5 text-sm border rounded-md bg-transparent border-slate-300 dark:border-slate-700"
                >
                    {SAT_SCENARIOS.map((sc) => (
                    <option key={sc.type} value={sc.type} className="dark:bg-slate-900">
                        {sc.label} — {sc.description}
                    </option>
                    ))}
                </select>
                </div>

                {selectedScenario === 'FAIL_FIRST_N' && (
                <div className="p-3 bg-slate-50 dark:bg-slate-900/60 rounded border border-slate-200 dark:border-slate-800 space-y-2">
                    <label className="block text-xs font-medium">
                    Número de fallas consecutivas iniciales (N):
                    </label>
                    <input
                    type="number"
                    min="1"
                    max="20"
                    value={failCountInput}
                    onChange={(e) =>
                        setFailCountInput(Math.max(1, parseInt(e.target.value, 10) || 1))
                    }
                    className="w-32 p-2 text-sm border rounded bg-transparent border-slate-300 dark:border-slate-700"
                    />
                    <p className="text-xs text-slate-500">
                    El simulador responderá con error 500 durante los primeros {failCountInput} intentos antes de certificar.
                    </p>
                </div>
                )}

                <button
                type="submit"
                disabled={isApplying}
                className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
                >
                {isApplying ? 'Guardando...' : 'Guardar escenario'}
                </button>
            </form>
            </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-lg shadow-sm overflow-hidden">
            <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
            <div>
                <h3 className="font-semibold text-base">Recepciones de Facturación</h3>
                <p className="text-xs text-slate-500">Documentos procesados por el simulador</p>
            </div>
            <span className="text-xs font-mono bg-slate-200 dark:bg-slate-800 px-2.5 py-1 rounded">
                Total: {invoices.length}
            </span>
            </div>

            {invoices.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
                No se han recibido facturas aún en el simulador.
            </div>
            ) : (
            <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Serie / Número</th>
                    <th className="px-4 py-3">Autorización / Motivo</th>
                    <th className="px-4 py-3">Hash (SHA-256)</th>
                    <th className="px-4 py-3">Idempotency Key</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/30">
                        <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                        {new Date(inv.createdAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                        <span
                            className={`px-2 py-0.5 text-xs font-bold rounded ${
                            inv.status === 'CERTIFIED'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                : inv.status === 'REJECTED'
                                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            }`}
                        >
                            {inv.status}
                        </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-xs">
                        {inv.series && inv.documentNumber
                            ? `${inv.series}-${inv.documentNumber}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-xs max-w-xs truncate">
                        {inv.authorizationNumber ? (
                            <span className="font-mono text-slate-700 dark:text-slate-300">
                            {inv.authorizationNumber}
                            </span>
                        ) : (
                            <span className="text-rose-600 dark:text-rose-400">
                            {inv.validationError || '—'}
                            </span>
                        )}
                        </td>
                        <td
                        className="px-4 py-3 font-mono text-xs text-slate-500 max-w-[120px] truncate"
                        title={inv.hash}
                        >
                        {inv.hash}
                        </td>
                        <td
                        className="px-4 py-3 font-mono text-xs text-slate-500 max-w-[120px] truncate"
                        title={inv.idempotencyKey || 'Sin clave'}
                        >
                        {inv.idempotencyKey || '—'}
                        </td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                            onClick={() => setSelectedXml(inv.xml)}
                            className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                        >
                            Ver XML
                        </button>
                        <button
                            onClick={() => handleDownloadXml(inv.xml, `sat-invoice-${inv.id}.xml`)}
                            className="text-xs text-slate-600 dark:text-slate-400 hover:underline"
                        >
                            Descargar
                        </button>
                        </td>
                    </tr>
                    ))}
                </tbody>
                </table>
            </div>
            )}
        </div>

        {selectedXml !== null && (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-lg max-w-3xl w-full p-6 space-y-4 max-h-[85vh] flex flex-col shadow-xl">
                <div className="flex justify-between items-center border-b pb-2 dark:border-slate-800">
                <h3 className="font-semibold text-base">Contenido XML Demostración</h3>
                <button
                    onClick={() => setSelectedXml(null)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg font-bold"
                >
                    ✕
                </button>
                </div>
                <pre className="p-4 bg-slate-950 text-slate-100 rounded text-xs font-mono overflow-auto flex-1 whitespace-pre-wrap">
                {selectedXml}
                </pre>
                <div className="flex justify-end">
                <button
                    onClick={() => setSelectedXml(null)}
                    className="px-4 py-2 text-xs font-medium bg-slate-200 dark:bg-slate-800 rounded hover:opacity-80"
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