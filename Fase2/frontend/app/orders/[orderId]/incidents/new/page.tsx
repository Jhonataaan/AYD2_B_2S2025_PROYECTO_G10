'use client';

import React, { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import { useSession } from '@/app/features/auth';
import { apiClient } from '@/app/shared/http/api-client';
import type { OrderDto, OrderItemDto } from '@/app/orders/types';
import {
  createOrderIncident,
  type CreateIncidentInput,
  type IncidentType,
} from '@/app/features/incidents';

interface PageProps {
  params: Promise<{ orderId: string }>;
}

export default function NewIncidentPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const orderId = resolvedParams.orderId;

  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useSession();

  const [order, setOrder] = useState<OrderDto | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(true);
  const [orderError, setOrderError] = useState<string | null>(null);

  // Form State
  const [incidentType, setIncidentType] = useState<IncidentType>('RETURN');
  const [reason, setReason] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [selectedItems, setSelectedItems] = useState<
    Record<string, { selected: boolean; quantity: number }>
  >({});

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push(`/login?redirect=/orders/${orderId}/incidents/new`);
    }
  }, [authLoading, isAuthenticated, router, orderId]);

  useEffect(() => {
    if (!isAuthenticated || !orderId) return;

    let isMounted = true;
    setLoadingOrder(true);
    setOrderError(null);

    apiClient
      .get<OrderDto>(`/orders/${encodeURIComponent(orderId)}`)
      .then((res) => {
        if (!isMounted) return;
        setOrder(res.data);

        // Initialize item selection map
        const initialSelection: Record<
          string,
          { selected: boolean; quantity: number }
        > = {};
        res.data.items.forEach((item) => {
          initialSelection[item.id] = {
            selected: false,
            quantity: 1,
          };
        });
        setSelectedItems(initialSelection);
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = axios.isAxiosError(err)
          ? err.response?.data?.detail || err.response?.data?.message || err.message
          : (err as Error).message || 'Error al cargar la orden';
        setOrderError(msg);
      })
      .finally(() => {
        if (isMounted) setLoadingOrder(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, orderId]);

  const handleToggleItem = (itemId: string) => {
    setSelectedItems((prev) => ({
      ...prev,
      [itemId]: {
        ...prev[itemId],
        selected: !prev[itemId]?.selected,
      },
    }));
  };

  const handleQuantityChange = (itemId: string, qty: number, maxQty: number) => {
    const validQty = Math.max(1, Math.min(qty, maxQty));
    setSelectedItems((prev) => ({
      ...prev,
      [itemId]: {
        ...prev[itemId],
        quantity: validQty,
      },
    }));
  };

  // Calculate estimated refund for selected items
  const calculateEstimatedRefund = () => {
    if (!order || incidentType === 'DELIVERY_CHANGE') return 0;
    let sumMinor = 0;
    order.items.forEach((item) => {
      const sel = selectedItems[item.id];
      if (sel && sel.selected) {
        sumMinor += item.unitPrice.amountMinor * sel.quantity;
      }
    });
    return sumMinor / 100;
  };

  const isDeliveryChangeAllowed =
    order?.status === 'CONFIRMED' || order?.status === 'PREPARING';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;

    setSubmitError(null);

    if (!reason.trim()) {
      setSubmitError('Por favor describe el motivo del reclamo o solicitud.');
      return;
    }

    const payload: CreateIncidentInput = {
      type: incidentType,
      reason: reason.trim(),
      evidenceUrl: evidenceUrl.trim() || undefined,
    };

    if (incidentType !== 'DELIVERY_CHANGE') {
      const itemsToSubmit = order.items
        .filter((it) => selectedItems[it.id]?.selected)
        .map((it) => ({
          orderItemId: it.id,
          quantity: selectedItems[it.id]?.quantity || 1,
        }));

      if (itemsToSubmit.length === 0) {
        setSubmitError(
          'Debes seleccionar al menos un producto para cambio o devolución.',
        );
        return;
      }
      payload.items = itemsToSubmit;
    }

    setSubmitting(true);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `inc-${Date.now()}`;

      const created = await createOrderIncident(order.id, payload, idempotencyKey);
      router.push(`/orders/${order.id}/incidents/${created.id}`);
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.detail ||
          err.response?.data?.message ||
          (err.response?.data?.errors
            ? JSON.stringify(err.response.data.errors)
            : err.message)
        : (err as Error).message || 'Error al registrar la incidencia';
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading || loadingOrder) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="animate-pulse space-y-4">
          <div className="h-6 bg-slate-200 rounded w-1/4"></div>
          <div className="h-10 bg-slate-200 rounded w-1/2"></div>
          <div className="h-64 bg-slate-200 rounded-xl"></div>
        </div>
      </div>
    );
  }

  if (orderError || !order) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-lg mx-auto">
          <svg className="w-12 h-12 mx-auto text-amber-500 mb-3 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <h2 className="text-lg font-bold text-slate-900 mb-2">
            No se pudo cargar la orden
          </h2>
          <p className="text-sm text-slate-600 mb-6">
            {orderError || 'La orden no existe o no tiene permisos para consultarla.'}
          </p>
          <Link
            href="/orders"
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition"
          >
            Volver a mis pedidos
          </Link>
        </div>
      </div>
    );
  }

  const isEligibleOrder = [
    'PAID',
    'CONFIRMED',
    'PREPARING',
    'IN_TRANSIT',
    'DELIVERED',
  ].includes(order.status);

  if (!isEligibleOrder) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-lg mx-auto">
          <svg className="w-12 h-12 mx-auto text-rose-500 mb-3 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
          </svg>
          <h2 className="text-lg font-bold text-slate-900 mb-2">
            Orden no elegible para incidencias
          </h2>
          <p className="text-sm text-slate-600 mb-6">
            La orden se encuentra en estado{' '}
            <span className="font-semibold">{order.status}</span>. Solo se pueden
            reportar incidencias sobre órdenes pagadas o confirmadas.
          </p>
          <Link
            href={`/orders/${order.id}`}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition"
          >
            Volver a la orden
          </Link>
        </div>
      </div>
    );
  }

  const estimatedRefund = calculateEstimatedRefund();

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <div className="mb-4">
        <Link
          href={`/orders/${order.id}`}
          className="text-xs font-medium text-slate-500 hover:text-blue-600 inline-flex items-center gap-1 transition"
        >
          <span>←</span>
          <span>Volver a la orden {order.orderNumber}</span>
        </Link>
      </div>

      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 mb-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Reportar Incidencia, Cambio o Devolución
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Orden <span className="font-mono font-semibold">{order.orderNumber}</span> •
              Estado: <span className="font-semibold">{order.status}</span>
            </p>
          </div>
          <span className="text-xs px-3 py-1 bg-purple-50 text-purple-700 border border-purple-200 rounded-full font-medium self-start sm:self-auto">
            Soporte al Cliente MegaStore
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Error Message */}
        {submitError && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2">
            <svg className="w-5 h-5 text-rose-600 shrink-0 stroke-current fill-none stroke-2 mt-0.5" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div>
              <p className="font-semibold">Error al registrar solicitud</p>
              <p className="text-xs mt-0.5">{submitError}</p>
            </div>
          </div>
        )}

        {/* Step 1: Type Selection */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 mb-1">
            1. Selecciona el tipo de solicitud
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Elige la opción que mejor describa lo que deseas realizar con tu pedido.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* RETURN */}
            <label
              className={`border-2 rounded-xl p-4 cursor-pointer transition flex flex-col justify-between ${
                incidentType === 'RETURN'
                  ? 'border-indigo-600 bg-indigo-50/40 text-indigo-950'
                  : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-indigo-100 text-indigo-700">
                    <svg className="w-6 h-6 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm">Devolución y Reembolso</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Devolver producto defectuoso o no deseado para recibir reembolso.
                    </p>
                  </div>
                </div>
                <input
                  type="radio"
                  name="incidentType"
                  value="RETURN"
                  checked={incidentType === 'RETURN'}
                  onChange={() => setIncidentType('RETURN')}
                  className="mt-1 text-indigo-600 focus:ring-indigo-500"
                />
              </div>
            </label>

            {/* CHANGE */}
            <label
              className={`border-2 rounded-xl p-4 cursor-pointer transition flex flex-col justify-between ${
                incidentType === 'CHANGE'
                  ? 'border-cyan-600 bg-cyan-50/40 text-cyan-950'
                  : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-cyan-100 text-cyan-700">
                    <svg className="w-6 h-6 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm">Cambio de Producto</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Cambio por defecto, garantía o talla del artículo original.
                    </p>
                  </div>
                </div>
                <input
                  type="radio"
                  name="incidentType"
                  value="CHANGE"
                  checked={incidentType === 'CHANGE'}
                  onChange={() => setIncidentType('CHANGE')}
                  className="mt-1 text-cyan-600 focus:ring-cyan-500"
                />
              </div>
            </label>

            {/* DELIVERY_CHANGE */}
            <label
              className={`border-2 rounded-xl p-4 cursor-pointer transition flex flex-col justify-between ${
                incidentType === 'DELIVERY_CHANGE'
                  ? 'border-amber-600 bg-amber-50/40 text-amber-950'
                  : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
              } ${!isDeliveryChangeAllowed ? 'opacity-50' : ''}`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-amber-100 text-amber-700">
                    <svg className="w-6 h-6 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm">Cambio de Entrega</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Modificar dirección o datos antes de entregar al transportista.
                    </p>
                  </div>
                </div>
                <input
                  type="radio"
                  name="incidentType"
                  value="DELIVERY_CHANGE"
                  checked={incidentType === 'DELIVERY_CHANGE'}
                  onChange={() => setIncidentType('DELIVERY_CHANGE')}
                  disabled={!isDeliveryChangeAllowed}
                  className="mt-1 text-amber-600 focus:ring-amber-500"
                />
              </div>
              {!isDeliveryChangeAllowed && (
                <span className="text-[10px] text-rose-600 font-semibold mt-2">
                  * No disponible (orden ya despachada o entregada)
                </span>
              )}
            </label>
          </div>
        </div>

        {/* Step 2: Items Picker (if RETURN or CHANGE) */}
        {incidentType !== 'DELIVERY_CHANGE' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-base font-bold text-slate-900">
                2. Selecciona los productos afectados
              </h2>
              <span className="text-xs text-slate-500">
                Indica los ítems y cantidades a incluir
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Marca las casillas correspondientes y especifica la cantidad que deseas devolver o cambiar.
            </p>

            <div className="space-y-3">
              {order.items.map((item) => {
                const isSelected = selectedItems[item.id]?.selected || false;
                const qty = selectedItems[item.id]?.quantity || 1;

                return (
                  <div
                    key={item.id}
                    className={`border rounded-xl p-4 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/20'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        id={`item-${item.id}`}
                        checked={isSelected}
                        onChange={() => handleToggleItem(item.id)}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                      <div>
                        <label
                          htmlFor={`item-${item.id}`}
                          className="text-sm font-bold text-slate-900 cursor-pointer block"
                        >
                          {item.productName}
                        </label>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-2">
                          <span className="font-mono">SKU: {item.sku}</span>
                          <span>•</span>
                          <span>Comprado: {item.quantity} {item.quantity === 1 ? 'unidad' : 'unidades'}</span>
                          <span>•</span>
                          <span className="font-semibold text-slate-700">
                            Unit: {item.unitPriceFormatted || `GTQ ${(item.unitPrice.amountMinor / 100).toFixed(2)}`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isSelected && (
                      <div className="flex items-center gap-3 self-end sm:self-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 w-full sm:w-auto justify-between sm:justify-start">
                        <span className="text-xs text-slate-600 font-medium">
                          Cantidad a procesar:
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleQuantityChange(item.id, qty - 1, item.quantity)
                            }
                            disabled={qty <= 1}
                            className="w-7 h-7 rounded border border-slate-300 bg-white text-slate-700 font-bold hover:bg-slate-100 disabled:opacity-40"
                          >
                            -
                          </button>
                          <span className="w-8 text-center font-bold text-sm font-mono">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleQuantityChange(item.id, qty + 1, item.quantity)
                            }
                            disabled={qty >= item.quantity}
                            className="w-7 h-7 rounded border border-slate-300 bg-white text-slate-700 font-bold hover:bg-slate-100 disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {incidentType === 'RETURN' && estimatedRefund > 0 && (
              <div className="mt-4 p-4 rounded-lg bg-emerald-50 border border-emerald-200 flex justify-between items-center text-sm">
                <span className="font-semibold text-emerald-900">
                  Monto estimado a reembolsar:
                </span>
                <span className="font-mono font-bold text-base text-emerald-800">
                  GTQ {estimatedRefund.toFixed(2)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Step 3: Reason & Evidence */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            {incidentType === 'DELIVERY_CHANGE' ? '2' : '3'}. Motivo y Evidencia
          </h2>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Motivo o descripción detallada <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={4}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                incidentType === 'DELIVERY_CHANGE'
                  ? 'Indica la nueva dirección exacta, referencias del domicilio y teléfono de contacto alternativo...'
                  : 'Explica con detalle el problema con el producto (defecto, empaque roto, talla incorrecta, no enciende, etc.)...'
              }
              className="w-full p-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              {reason.length} / 1000 caracteres
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Enlace de Evidencia (Fotografía o Video) (Opcional)
            </label>
            <input
              type="url"
              value={evidenceUrl}
              onChange={(e) => setEvidenceUrl(e.target.value)}
              placeholder="https://ejemplo.com/fotos/evidencia_dano.jpg"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-xs"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Puedes adjuntar un enlace público a Google Drive, Dropbox o repositorio con imágenes del estado del producto.
            </p>
          </div>
        </div>

        {/* Buttons */}
        <div className="flex items-center justify-end gap-3">
          <Link
            href={`/orders/${order.id}`}
            className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
          >
            Cancelar
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition disabled:opacity-50 flex items-center gap-2"
          >
            {submitting ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                <span>Registrando solicitud...</span>
              </>
            ) : (
              <span>Enviar Solicitud de Incidencia</span>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
