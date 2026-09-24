'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient } from '@/app/shared/http/api-client';
import { useSessionStore } from './../../features/auth/session/model/session.store';

interface InvoiceData {
    id: string;
    orderId: string;
    taxId: string;
    customerName: string;
    series: string | null;
    documentNumber: string | null;
    authorizationNumber: string | null;
    hash: string | null;
    status: 'PENDING' | 'SENT' | 'CERTIFIED' | 'REJECTED';
    totalAmount: string;
    currency: string;
    rejectionReason: string | null;
    attempts: number;
    certifiedAt: string | null;
}

interface InvoiceCardProps {
    orderId: string;
    orderStatus: string;
}

export function InvoiceCard({ orderId, orderStatus }: InvoiceCardProps) {
    const [invoice, setInvoice] = useState<InvoiceData | null>(null);
    const [loading, setLoading] = useState(true);
    const [downloadingXml, setDownloadingXml] = useState(false);

    useEffect(() => {
        let isMounted = true;

        async function loadInvoice() {
        try {
            const res = await apiClient.get<InvoiceData>(`/orders/${encodeURIComponent(orderId)}/invoice`);
            if (isMounted) setInvoice(res.data);
        } catch {
            if (isMounted) setInvoice(null);
        } finally {
            if (isMounted) setLoading(false);
        }
        }

    loadInvoice();

    const interval = setInterval(() => {
        if (orderStatus === 'PENDING_FISCAL' || invoice?.status === 'PENDING' || invoice?.status === 'SENT') {
            loadInvoice();
        }
    }, 4000);

    return () => {
        isMounted = false;
        clearInterval(interval);
    };
    }, [orderId, orderStatus, invoice?.status]);

    const handleDownloadXml = async () => {
        try {
            setDownloadingXml(true);
            
            // 1. Obtener el token 
            let token = useSessionStore.getState().accessToken 
                || (typeof window !== 'undefined' ? localStorage.getItem('sgo_access_token') : null);

            const apiBase = process.env.NEXT_PUBLIC_API_URL || '/api';
            let res = await fetch(`${apiBase}/orders/${encodeURIComponent(orderId)}/invoice/xml`, {
                headers: {
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                credentials: 'include',
            });

            // 2. Si responde 401, intentar refrescar la sesion y reintentar la descarga
            if (res.status === 401) {
                const refreshRes = await fetch(`${apiBase}/auth/refresh`, {
                    method: 'POST',
                    credentials: 'include',
                });

                if (refreshRes.ok) {
                    const data = await refreshRes.json();
                    token = data.accessToken;
                    if (data.accessToken && data.user) {
                        useSessionStore.getState().establish(data);
                    }
                    if (token && typeof window !== 'undefined') {
                        localStorage.setItem('sgo_access_token', token);
                    }
                    res = await fetch(`${apiBase}/orders/${encodeURIComponent(orderId)}/invoice/xml`, {
                        headers: {
                            ...(token ? { Authorization: `Bearer ${token}` } : {}),
                        },
                        credentials: 'include',
                    });
                }
            }

            if (!res.ok) throw new Error('No se pudo descargar el XML');

            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `DTE-${invoice?.series || 'ORD'}-${invoice?.documentNumber || orderId}.xml`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
        } catch (err: any) {
            alert(err.message || 'Error al descargar el XML');
        } finally {
            setDownloadingXml(false);
        }
    };

    if (loading) {
        return (
        <div className="mb-6 p-4 border rounded-xl bg-slate-50 border-slate-200 text-xs text-slate-500 animate-pulse">
            Consultando información tributaria del pedido...
        </div>
        );
    }

    if (!invoice) return null;

    return (
        <div className="mb-6 border rounded-xl bg-white shadow-sm overflow-hidden border-slate-200">
        {/* Banner de Entorno Simulado */}
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs font-semibold text-amber-800 flex items-center justify-between">
            <span> ENTORNO SIMULADOR SAT - Comprobante demostrativo sin validez tributaria</span>
            <span className="font-mono text-[11px] text-amber-700">Factura: {invoice.id.slice(0, 8)}...</span>
        </div>

        <div className="p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
            <div>
                <h3 className="text-sm font-bold text-slate-900">
                Facturación Electrónica (DTE)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                Receptor: <span className="font-medium text-slate-700">{invoice.customerName}</span> (NIT: {invoice.taxId})
                </p>
            </div>

            <div className="flex items-center gap-2">
                {invoice.status === 'CERTIFIED' && (
                <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-emerald-100 text-emerald-800">
                    ✓ CERTIFICADA
                </span>
                )}
                {(invoice.status === 'PENDING' || invoice.status === 'SENT') && (
                <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-blue-100 text-blue-800 animate-pulse">
                    CERTIFICANDO CON SAT
                </span>
                )}
                {invoice.status === 'REJECTED' && (
                <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-red-100 text-red-800">
                    ✕ RECHAZADA
                </span>
                )}
            </div>
            </div>

            {/* Retencion de Despacho en PENDING_FISCAL */}
            {orderStatus === 'PENDING_FISCAL' && invoice.status !== 'CERTIFIED' && (
            <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800 flex items-start gap-2">
                <span className="text-base leading-none"></span>
                <div>
                <p className="font-bold">Despacho en pausa por validación fiscal</p>
                <p className="text-blue-700 mt-0.5">
                    El pago está registrado. La preparación física y entrega comenzarán tan pronto como el SAT emita la certificación tributaria.
                </p>
                </div>
            </div>
            )}

            {/* Motivo de rechazo si ocurrio */}
            {invoice.status === 'REJECTED' && (
            <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                <p className="font-bold">Rechazo informado por el simulador SAT:</p>
                <p className="mt-0.5">{invoice.rejectionReason || 'Error en la validación fiscal del DTE'}</p>
            </div>
            )}

            {/* Detalle certificado */}
            {invoice.status === 'CERTIFIED' && (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div>
                <span className="text-slate-400 block font-medium">Serie / Documento</span>
                <span className="font-mono font-bold text-slate-800">
                    {invoice.series} - {invoice.documentNumber}
                </span>
                </div>
                <div>
                <span className="text-slate-400 block font-medium">Autorización (CAE)</span>
                <span className="font-mono font-medium text-slate-800 truncate block" title={invoice.authorizationNumber || ''}>
                    {invoice.authorizationNumber}
                </span>
                </div>
                <div>
                <span className="text-slate-400 block font-medium">Fecha Certificación</span>
                <span className="text-slate-800">
                    {invoice.certifiedAt ? new Date(invoice.certifiedAt).toLocaleString('es-GT') : 'Completada'}
                </span>
                </div>
                <div>
                <span className="text-slate-400 block font-medium">Monto Facturado</span>
                <span className="font-mono font-bold text-blue-700">
                    {invoice.currency} {Number(invoice.totalAmount).toFixed(2)}
                </span>
                </div>
            </div>
            )}

            {/* Acciones */}
            {invoice.status === 'CERTIFIED' && (
            <div className="mt-4 flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                onClick={handleDownloadXml}
                disabled={downloadingXml}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 text-slate-700 transition disabled:opacity-50"
                >
                {downloadingXml ? 'Descargando...' : 'Descargar XML DTE'}
                </button>
                <Link
                href={`/orders/${orderId}/invoice`}
                target="_blank"
                className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition"
                >
                Ver Factura Imprimible
                </Link>
            </div>
            )}
        </div>
        </div>
    );
}