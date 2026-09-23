'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiClient } from '@/app/shared/http/api-client';

interface ErpBatchItem {
    id: string;
    periodStart: string;
    periodEnd: string;
    format: 'CSV' | 'XML';
    salesCount: number;
    totalAmount: string;
    checksum: string;
    status: 'PENDING' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'FAILED';
    attempts: number;
    idempotencyKey: string;
    externalBatchId: string | null;
    ackPayload: Record<string, unknown> | null;
    lastErrorSanitized: string | null;
    executedAt: string | null;
    createdAt: string;
}

interface ErpBatchDetail extends ErpBatchItem {
    payloadContent: string;
    sales: Array<{
        orderId: string;
        orderNumber: string;
        amount: string;
        batchStatus: string;
        confirmedAt: string;
    }>;
}

export default function ErpBatchesPage() {
    const [batches, setBatches] = useState<ErpBatchItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const [limit] = useState(10);
    const [selectedBatch, setSelectedBatch] = useState<ErpBatchDetail | null>(null);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [retryingId, setRetryingId] = useState<string | null>(null);
    const [schedule, setSchedule] = useState<{ intervalMinutes: number } | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const fetchSchedule = useCallback(async () => {
        try {
        const res = await apiClient.get<any>('/operations/erp/schedule');
        setSchedule(res.data);
        } catch {
        // Ignorar si el usuario no tiene permisos de schedule
        }
    }, []);

    const fetchBatches = useCallback(async () => {
        try {
        setLoading(true);
        setActionError(null);
        const res = await apiClient.get<any>('/operations/erp/batches', {
            params: { page, limit },
        });
        setBatches(res.data?.items || []);
        setTotal(res.data?.total || 0);
        } catch (err: any) {
        setActionError(err?.response?.data?.detail || 'Error al cargar los lotes ERP.');
        } finally {
        setLoading(false);
        }
    }, [page, limit]);

    useEffect(() => {
        fetchBatches();
        fetchSchedule();
    }, [fetchBatches, fetchSchedule]);

    const handleOpenDetail = async (batchId: string) => {
        try {
        setLoadingDetail(true);
        const res = await apiClient.get<ErpBatchDetail>(`/operations/erp/batches/${batchId}`);
        setSelectedBatch(res.data);
        } catch (err: any) {
        alert(err?.response?.data?.detail || 'Error al cargar el detalle del lote.');
        } finally {
        setLoadingDetail(false);
        }
    };

    const handleDownload = async (batch: ErpBatchItem) => {
        try {
        const res = await apiClient.get(`/operations/erp/batches/${batch.id}/download`, {
            responseType: 'blob',
        });
        const extension = batch.format.toLowerCase();
        const url = window.URL.createObjectURL(new Blob([res.data]));
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `erp-batch-${batch.id.slice(0, 8)}.${extension}`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        } catch (err: any) {
        alert('Error al descargar el archivo del lote.');
        }
    };

    const handleRetry = async (batchId: string) => {
        if (!confirm(`¿Deseas reintentar la transmisión del lote ${batchId.slice(0, 8)}?`)) return;
        try {
        setRetryingId(batchId);
        await apiClient.post(`/operations/erp/batches/${batchId}/retry`);
        await fetchBatches();
        if (selectedBatch && selectedBatch.id === batchId) {
            await handleOpenDetail(batchId);
        }
        } catch (err: any) {
        alert(err?.response?.data?.detail || 'Error al reintentar el lote.');
        } finally {
        setRetryingId(null);
        }
    };

    const getStatusBadge = (status: string) => {
        switch (status) {
        case 'ACCEPTED':
            return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300">ACCEPTED</span>;
        case 'SENT':
            return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-300">SENT</span>;
        case 'PENDING':
            return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">PENDING</span>;
        case 'REJECTED':
            return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-300">REJECTED</span>;
        case 'FAILED':
            return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800 border border-red-300">FAILED</span>;
        default:
            return <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">{status}</span>;
        }
    };

    const totalPages = Math.ceil(total / limit) || 1;

    return (
        <div className="space-y-6 max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
        {/* Encabezado y resumen del cron */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Exportación Contable (ERP)</h1>
            <p className="text-sm text-slate-500 mt-1">
                Gestión y auditoría de lotes periódicos consolidados de ventas hacia ERP Core.
            </p>
            </div>
            <div className="flex items-center gap-3">
            {schedule && (
                <div className="text-right bg-slate-50 px-4 py-2 rounded-lg border border-slate-200">
                <span className="text-xs text-slate-500 block uppercase font-medium">Ciclo automático</span>
                <span className="text-sm font-semibold text-slate-800">Cada {schedule.intervalMinutes} minutos</span>
                </div>
            )}
            <button
                onClick={() => fetchBatches()}
                disabled={loading}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-colors shadow-sm disabled:opacity-50"
            >
                {loading ? 'Actualizando...' : 'Refrescar'}
            </button>
            </div>
        </div>

        {actionError && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-sm">
            {actionError}
            </div>
        )}

        {/* Tabla de Lotes */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200 uppercase text-xs">
                <tr>
                    <th className="px-6 py-3.5">ID / Checksum</th>
                    <th className="px-6 py-3.5">Período</th>
                    <th className="px-6 py-3.5">Formato</th>
                    <th className="px-6 py-3.5">Ventas</th>
                    <th className="px-6 py-3.5">Total</th>
                    <th className="px-6 py-3.5">Estado</th>
                    <th className="px-6 py-3.5">Intentos</th>
                    <th className="px-6 py-3.5 text-right">Acciones</th>
                </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                {loading && batches.length === 0 ? (
                    <tr>
                    <td colSpan={8} className="px-6 py-12 text-center text-slate-400">
                        Cargando lotes de exportación...
                    </td>
                    </tr>
                ) : batches.length === 0 ? (
                    <tr>
                    <td colSpan={8} className="px-6 py-12 text-center text-slate-400">
                        No se han registrado lotes de exportación ERP.
                    </td>
                    </tr>
                ) : (
                    batches.map((batch) => (
                    <tr key={batch.id} className="hover:bg-slate-50/75 transition-colors">
                        <td className="px-6 py-4">
                        <div className="font-mono text-xs font-semibold text-slate-900">{batch.id.slice(0, 8)}...</div>
                        <div className="font-mono text-[11px] text-slate-400" title={batch.checksum}>
                            SHA: {batch.checksum.slice(0, 10)}...
                        </div>
                        </td>
                        <td className="px-6 py-4 text-xs">
                        <div>{new Date(batch.periodStart).toLocaleDateString()}</div>
                        <div className="text-slate-400">a {new Date(batch.periodEnd).toLocaleDateString()}</div>
                        </td>
                        <td className="px-6 py-4">
                        <span className="font-mono text-xs px-2 py-0.5 bg-slate-100 rounded border border-slate-200 font-medium">
                            {batch.format}
                        </span>
                        </td>
                        <td className="px-6 py-4 font-medium text-slate-800">{batch.salesCount}</td>
                        <td className="px-6 py-4 font-semibold text-slate-900">Q{Number(batch.totalAmount).toFixed(2)}</td>
                        <td className="px-6 py-4">{getStatusBadge(batch.status)}</td>
                        <td className="px-6 py-4 font-mono text-xs">{batch.attempts}</td>
                        <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap">
                        <button
                            onClick={() => handleOpenDetail(batch.id)}
                            className="px-2.5 py-1 text-xs font-medium text-indigo-600 hover:text-indigo-900 hover:bg-indigo-50 rounded transition-colors"
                        >
                            Detalle
                        </button>
                        <button
                            onClick={() => handleDownload(batch)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                        >
                            Descargar
                        </button>
                        {(batch.status === 'FAILED' || batch.status === 'REJECTED') && (
                            <button
                            onClick={() => handleRetry(batch.id)}
                            disabled={retryingId === batch.id}
                            className="px-2.5 py-1 text-xs font-medium text-amber-700 hover:text-amber-900 hover:bg-amber-50 rounded transition-colors disabled:opacity-50"
                            >
                            {retryingId === batch.id ? 'Reintentando...' : 'Reintentar'}
                            </button>
                        )}
                        </td>
                    </tr>
                    ))
                )}
                </tbody>
            </table>
            </div>

            {/* Paginación */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
            <span className="text-xs text-slate-500">
                Mostrando página <span className="font-semibold">{page}</span> de <span className="font-semibold">{totalPages}</span> ({total} registros totales)
            </span>
            <div className="flex gap-2">
                <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-3 py-1 bg-white border border-slate-300 text-xs rounded font-medium disabled:opacity-50 hover:bg-slate-50"
                >
                Anterior
                </button>
                <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="px-3 py-1 bg-white border border-slate-300 text-xs rounded font-medium disabled:opacity-50 hover:bg-slate-50"
                >
                Siguiente
                </button>
            </div>
            </div>
        </div>

        {/* Modal de Detalle */}
        {selectedBatch && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
            <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col border border-slate-200">
                {/* Modal Header */}
                <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50 rounded-t-xl">
                <div>
                    <h3 className="text-lg font-bold text-slate-900">
                    Lote ERP: <span className="font-mono text-indigo-600">{selectedBatch.id}</span>
                    </h3>
                    <span className="text-xs text-slate-500">Idempotency Key: {selectedBatch.idempotencyKey}</span>
                </div>
                <button
                    onClick={() => setSelectedBatch(null)}
                    className="text-slate-400 hover:text-slate-600 text-xl font-bold p-1 leading-none"
                >
                    &times;
                </button>
                </div>

                {/* Modal Body */}
                <div className="p-6 overflow-y-auto space-y-6">
                {/* Resumen */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-lg border border-slate-200 text-xs">
                    <div>
                    <span className="text-slate-400 block uppercase">Estado</span>
                    <div className="mt-1">{getStatusBadge(selectedBatch.status)}</div>
                    </div>
                    <div>
                    <span className="text-slate-400 block uppercase">Total Lote</span>
                    <span className="text-sm font-bold text-slate-900 mt-1 block">
                        Q{Number(selectedBatch.totalAmount).toFixed(2)}
                    </span>
                    </div>
                    <div>
                    <span className="text-slate-400 block uppercase">Ventas Exportadas</span>
                    <span className="text-sm font-semibold text-slate-800 mt-1 block">{selectedBatch.salesCount}</span>
                    </div>
                    <div>
                    <span className="text-slate-400 block uppercase">External Batch ID</span>
                    <span className="font-mono text-slate-700 mt-1 block truncate" title={selectedBatch.externalBatchId || 'N/A'}>
                        {selectedBatch.externalBatchId || 'Sin confirmar'}
                    </span>
                    </div>
                </div>

                {/* Errores sanitizados */}
                {selectedBatch.lastErrorSanitized && (
                    <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg">
                    <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wider mb-1">Última Observación / Error</h4>
                    <pre className="text-xs text-rose-700 whitespace-pre-wrap font-mono">
                        {selectedBatch.lastErrorSanitized}
                    </pre>
                    </div>
                )}

                {/* Payload de ACK del Simulador */}
                {selectedBatch.ackPayload && (
                    <div className="p-4 bg-slate-900 rounded-lg text-slate-100">
                    <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">ACK Receptor ERP</h4>
                    <pre className="text-xs font-mono overflow-x-auto">
                        {JSON.stringify(selectedBatch.ackPayload, null, 2)}
                    </pre>
                    </div>
                )}

                {/* Desglose de Ventas */}
                <div>
                    <h4 className="text-sm font-semibold text-slate-900 mb-3">Ventas asociadas al lote</h4>
                    <div className="border border-slate-200 rounded-lg overflow-hidden max-h-56 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase">
                        <tr>
                            <th className="px-4 py-2.5">No. Orden</th>
                            <th className="px-4 py-2.5">Fecha Confirmación</th>
                            <th className="px-4 py-2.5">Monto</th>
                            <th className="px-4 py-2.5">Estado en Lote</th>
                        </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                        {selectedBatch.sales?.map((sale) => (
                            <tr key={sale.orderId} className="hover:bg-slate-50">
                            <td className="px-4 py-2 font-mono font-medium text-slate-900">{sale.orderNumber}</td>
                            <td className="px-4 py-2 text-slate-500">{new Date(sale.confirmedAt).toLocaleString()}</td>
                            <td className="px-4 py-2 font-semibold text-slate-800">Q{Number(sale.amount).toFixed(2)}</td>
                            <td className="px-4 py-2">
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                                {sale.batchStatus}
                                </span>
                            </td>
                            </tr>
                        ))}
                        </tbody>
                    </table>
                    </div>
                </div>
                </div>

                {/* Modal Footer */}
                <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex justify-between items-center rounded-b-xl">
                <button
                    onClick={() => handleDownload(selectedBatch)}
                    className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold rounded-lg transition-colors"
                >
                    Descargar {selectedBatch.format}
                </button>
                <button
                    onClick={() => setSelectedBatch(null)}
                    className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg transition-colors"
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