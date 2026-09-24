'use client';

import React, { useEffect, useState, use } from 'react';
import { apiClient } from '@/app/shared/http/api-client';
import Link from 'next/link';

interface PageProps {
    params: Promise<{ orderId: string }>;
}

export default function PrintableInvoicePage({ params }: PageProps) {
    const resolvedParams = use(params);
    const orderId = resolvedParams.orderId;

    const [invoice, setInvoice] = useState<any>(null);
    const [order, setOrder] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        async function loadData() {
        try {
            const [invRes, orderRes] = await Promise.all([
            apiClient.get<any>(`/orders/${encodeURIComponent(orderId)}/invoice`),
            apiClient.get<any>(`/orders/${encodeURIComponent(orderId)}`),
            ]);
            setInvoice(invRes.data);
            setOrder(orderRes.data);
        } catch (err) {
            console.error('Error cargando documento', err);
        } finally {
            setLoading(false);
        }
        }
        if (orderId) loadData();
    }, [orderId]);

    if (loading) {
        return <div className="p-8 text-center text-gray-500">Generando vista de factura...</div>;
    }

    if (!invoice) {
        return (
        <div className="p-8 text-center text-red-600">
            No se encontró información fiscal para esta orden.
        </div>
        );
    }

    return (
        <div className="min-h-screen bg-neutral-100 p-4 sm:p-8 print:p-0 print:bg-white text-gray-900 font-sans">
        {/* Botones de accion (ocultos al imprimir) */}
        <div className="max-w-3xl mx-auto mb-4 flex justify-between items-center print:hidden">
                <Link
                href={`/orders/${orderId}`}
                className="text-sm text-gray-600 hover:text-black font-medium"
                >
                ← Volver a la orden
                </Link>
                <button
                onClick={() => window.print()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-sm font-semibold shadow-sm"
                >
                Imprimir Factura / Guardar PDF
                </button>
        </div>

        {/* Hoja de la factura */}
        <div className="max-w-3xl mx-auto bg-white border border-gray-300 p-8 shadow-md rounded print:shadow-none print:border-none print:max-w-full">
            {/* Banner de Simulacion */}
            <div className="border border-dashed border-amber-500 bg-amber-50 p-2 text-center text-xs font-semibold text-amber-800 mb-6">
            ENTORNO SIMULADOR SAT - DOCUMENTO EMITIDO EN AMBIENTE DE PRUEBAS SIN VALIDEZ TRIBUTARIA
            </div>

            {/* Encabezado */}
            <div className="flex justify-between items-start border-b pb-6">
            <div>
                <h1 className="text-2xl font-bold tracking-tight text-gray-900">SGO-LOGIC S.A.</h1>
                <p className="text-xs text-gray-500 mt-1">Soluciones Logísticas y Comercio Digital</p>
                <p className="text-xs text-gray-600">NIT Emisor: 99887766</p>
                <p className="text-xs text-gray-600">Ciudad de Guatemala, Guatemala</p>
            </div>
            <div className="text-right">
                <h2 className="text-base font-bold text-indigo-700">DOCUMENTO TRIBUTARIO ELECTRÓNICO</h2>
                <p className="text-xs font-mono font-semibold mt-1">
                Serie: {invoice.series || '---'} | No. {invoice.documentNumber || '---'}
                </p>
                <p className="text-[11px] text-gray-500 mt-1 font-mono">
                Autorización: {invoice.authorizationNumber || 'EN TRÁMITE'}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                Fecha: {invoice.certifiedAt ? new Date(invoice.certifiedAt).toLocaleString('es-GT') : new Date().toLocaleString('es-GT')}
                </p>
            </div>
            </div>

            {/* Datos Receptor */}
            <div className="my-6 grid grid-cols-2 gap-4 text-xs bg-gray-50 p-4 rounded border">
            <div>
                <span className="text-gray-500 block font-medium">RECEPTOR / CLIENTE</span>
                <p className="font-semibold text-sm text-gray-800">{invoice.customerName}</p>
                <p className="text-gray-600">NIT / CUI: <span className="font-mono font-medium">{invoice.taxId}</span></p>
            </div>
            <div>
                <span className="text-gray-500 block font-medium">DETALLES DE OPERACIÓN</span>
                <p className="text-gray-600">Orden de Compra: <span className="font-mono font-medium">{order?.orderNumber || orderId}</span></p>
                <p className="text-gray-600">Estado Fiscal: <span className="font-semibold text-emerald-700">{invoice.status}</span></p>
            </div>
            </div>

            {/* Tabla de Productos */}
            <div className="mt-6">
            <table className="w-full text-xs text-left">
                <thead>
                <tr className="border-b bg-gray-100 font-semibold text-gray-700">
                    <th className="py-2 px-3">Descripción</th>
                    <th className="py-2 px-3 text-center">Cant.</th>
                    <th className="py-2 px-3 text-right">P. Unitario</th>
                    <th className="py-2 px-3 text-right">Subtotal</th>
                </tr>
                </thead>
                <tbody className="divide-y">
                {order?.items?.map((item: any, idx: number) => (
                    <tr key={idx}>
                    <td className="py-2.5 px-3">
                        <p className="font-medium text-gray-800">{item.productName || item.sku}</p>
                        <p className="text-[10px] text-gray-400 font-mono">SKU: {item.sku}</p>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono">{item.quantity}</td>
                    <td className="py-2.5 px-3 text-right font-mono">
                        {invoice.currency} {Number(item.unitPrice?.amountMinor ? item.unitPrice.amountMinor / 100 : item.unitPriceAmount || 0).toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-medium">
                        {invoice.currency} {Number(item.subtotal?.amountMinor ? item.subtotal.amountMinor / 100 : item.subtotalAmount || 0).toFixed(2)}
                    </td>
                    </tr>
                )) || (
                    <tr>
                    <td colSpan={4} className="py-4 text-center text-gray-400">Items de la orden</td>
                    </tr>
                )}
                </tbody>
            </table>
            </div>

            {/* Totales y QR */}
            <div className="mt-8 border-t pt-4 flex justify-between items-end">
            <div className="flex items-center gap-3">
                <div className="w-20 h-20 bg-gray-200 border border-gray-300 flex items-center justify-center text-[10px] text-gray-600 text-center font-mono p-1">
                [QR DEMO<br />{invoice.series}-{invoice.documentNumber}]
                </div>
                <div className="text-[10px] text-gray-500 font-mono">
                <p>Certificador: SIMULADOR SAT</p>
                <p>Hash DTE: {invoice.hash?.slice(0, 24) || 'e3b0c44298fc1c149afbf4c8'}...</p>
                </div>
            </div>

            <div className="w-56 space-y-1.5 text-xs text-right">
                <div className="flex justify-between text-gray-600">
                <span>Subtotal:</span>
                <span className="font-mono">{invoice.currency} {Number(invoice.totalAmount).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                <span>IVA Incluido:</span>
                <span className="font-mono">{invoice.currency} {(Number(invoice.totalAmount) * 0.12).toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-t pt-1.5 font-bold text-sm text-gray-900">
                <span>Gran Total:</span>
                <span className="font-mono">{invoice.currency} {Number(invoice.totalAmount).toFixed(2)}</span>
                </div>
            </div>
            </div>
        </div>
        </div>
    );
}