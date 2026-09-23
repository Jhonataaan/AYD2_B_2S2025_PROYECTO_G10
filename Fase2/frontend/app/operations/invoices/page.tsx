'use client';

import React, { useEffect, useState } from 'react';
import { apiClient } from '@/app/shared/http/api-client';
import axios from 'axios';

interface InvoiceListItem {
  id: string;
  orderId: string;
  orderNumber: string;
  taxId: string;
  customerName: string;
  series: string | null;
  documentNumber: string | null;
  authorizationNumber: string | null;
  status: 'PENDING' | 'SENT' | 'CERTIFIED' | 'REJECTED';
  totalAmount: string;
  currency: string;
  attempts: number;
  rejectionReason: string | null;
  createdAt: string;
}

export default function OperationsInvoicesPage() {
  const [invoices, setInvoices] = useState<InvoiceListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [orderFilter, setOrderFilter] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const fetchInvoices = async () => {
    try {
      setLoading(true);
      const params: Record<string, string> = {};
      if (statusFilter) params.status = statusFilter;
      if (orderFilter) params.orderNumber = orderFilter;

      const res = await apiClient.get<any>('/operations/invoices', { params });
      setInvoices(res.data?.items || []);
    } catch (err: any) {
      console.error('Error cargando facturas:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, [statusFilter]);

  const handleRetry = async (invoiceId: string) => {
    if (!confirm('¿Deseas reenviar esta factura al SAT Simulator para un nuevo intento de certificación?')) {
      return;
    }

    try {
      setRetryingId(invoiceId);
      await apiClient.post(`/operations/invoices/${invoiceId}/retry`, {});
      alert('Reintento encolado con éxito');
      fetchInvoices();
      if (selectedInvoice?.id === invoiceId) {
        setSelectedInvoice(null);
      }
    } catch (err: any) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message || err.response?.data?.detail || err.message
        : (err as Error).message || 'Error al solicitar el reintento';
      alert(msg);
    } finally {
      setRetryingId(null);
    }
  };

  const handleViewDetail = async (invoiceId: string) => {
    try {
      const res = await apiClient.get<any>(`/operations/invoices/${invoiceId}`);
      setSelectedInvoice(res.data);
    } catch (err: any) {
      alert('No se pudo cargar el detalle de la factura');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Bandeja de Facturación Electrónica</h1>
          <p className="text-sm text-gray-500">Monitoreo, auditoría y contingencia de DTE con SAT</p>
        </div>
        <div className="bg-amber-100 text-amber-900 border border-amber-300 text-xs px-3 py-1.5 rounded-md font-semibold">
          Ambiente SAT Simulator Activo
        </div>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800">
        <div>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Estado Fiscal</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full text-sm border rounded-lg p-2 dark:bg-gray-800 dark:border-gray-700"
          >
            <option value="">Todos los estados</option>
            <option value="CERTIFIED">Certificadas</option>
            <option value="PENDING">Pendientes</option>
            <option value="SENT">Enviadas</option>
            <option value="REJECTED">Rechazadas</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">No. Orden</label>
          <input
            type="text"
            placeholder="Buscar por orden..."
            value={orderFilter}
            onChange={(e) => setOrderFilter(e.target.value)}
            className="w-full text-sm border rounded-lg p-2 dark:bg-gray-800 dark:border-gray-700"
          />
        </div>

        <div className="flex items-end">
          <button
            onClick={fetchInvoices}
            className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold transition"
          >
            Filtrar
          </button>
        </div>
      </div>

      {/* Tabla */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden shadow-sm">
        <table className="w-full text-sm text-left">
          <thead className="bg-gray-50 dark:bg-gray-800/60 text-xs text-gray-500 uppercase">
            <tr>
              <th className="py-3 px-4">Orden</th>
              <th className="py-3 px-4">Receptor</th>
              <th className="py-3 px-4">Serie / No.</th>
              <th className="py-3 px-4">Monto</th>
              <th className="py-3 px-4">Estado</th>
              <th className="py-3 px-4">Intentos</th>
              <th className="py-3 px-4 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {loading ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-400">Cargando facturas...</td>
              </tr>
            ) : invoices.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-400">No se encontraron facturas registradas</td>
              </tr>
            ) : (
              invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/40">
                  <td className="py-3 px-4 font-mono font-medium text-gray-900 dark:text-white">
                    {inv.orderNumber}
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium text-gray-800 dark:text-gray-200">{inv.customerName}</p>
                    <p className="text-xs text-gray-400 font-mono">NIT: {inv.taxId}</p>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs">
                    {inv.series && inv.documentNumber ? `${inv.series}-${inv.documentNumber}` : '---'}
                  </td>
                  <td className="py-3 px-4 font-mono">
                    {inv.currency} {Number(inv.totalAmount).toFixed(2)}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                        inv.status === 'CERTIFIED'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : inv.status === 'REJECTED'
                          ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                          : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                      }`}
                    >
                      {inv.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs">{inv.attempts}</td>
                  <td className="py-3 px-4 text-right space-x-2">
                    <button
                      onClick={() => handleViewDetail(inv.id)}
                      className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
                    >
                      Detalle
                    </button>
                    {inv.status !== 'CERTIFIED' && (
                      <button
                        onClick={() => handleRetry(inv.id)}
                        disabled={retryingId === inv.id}
                        className="text-xs text-amber-600 hover:text-amber-800 font-medium disabled:opacity-50"
                      >
                        {retryingId === inv.id ? 'Reintentando...' : 'Reintentar'}
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal de Detalle */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-bold">Detalle de Auditoría Fiscal: Factura {selectedInvoice.id.slice(0, 8)}</h3>
              <button onClick={() => setSelectedInvoice(null)} className="text-gray-400 hover:text-black">✕</button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 bg-gray-50 dark:bg-gray-800 p-3 rounded">
                <p><strong>Orden:</strong> {selectedInvoice.orderNumber}</p>
                <p><strong>Estado:</strong> {selectedInvoice.status}</p>
                <p><strong>Autorización SAT:</strong> {selectedInvoice.authorizationNumber || 'N/A'}</p>
                <p><strong>Hash:</strong> {selectedInvoice.hash || 'N/A'}</p>
              </div>

              {selectedInvoice.rejectionReason && (
                <div className="p-3 bg-red-50 text-red-700 rounded border border-red-200">
                  <strong>Motivo de rechazo:</strong> {selectedInvoice.rejectionReason}
                </div>
              )}

              <div>
                <h4 className="font-bold mb-1">Historial de Intentos ({selectedInvoice.attemptsHistory?.length || 0})</h4>
                <div className="space-y-2">
                  {selectedInvoice.attemptsHistory?.map((att: any) => (
                    <div key={att.id} className="p-2 border rounded font-mono text-[11px] bg-gray-50 dark:bg-gray-800">
                      <div className="flex justify-between">
                        <span>Intento #{att.attemptNumber} - Estado: {att.status}</span>
                        <span>{new Date(att.createdAt).toLocaleTimeString()}</span>
                      </div>
                      {att.errorMessage && <p className="text-red-500 mt-1">Error: {att.errorMessage}</p>}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t">
              <button
                onClick={() => setSelectedInvoice(null)}
                className="px-4 py-1.5 text-xs font-medium bg-gray-200 dark:bg-gray-700 rounded hover:bg-gray-300"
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